# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

Two apps in one repo, deployed as two Docker images:

- `backend/` — Strapi 5 (TypeScript) + Postgres. Owns all business rules.
- `frontend/` — Next.js 16 App Router (React 19). Has its own [CLAUDE.md](frontend/CLAUDE.md) with frontend-specific detail.
- `scripts/` — Postgres init (`init-databases-and-users.sh`) and dev/prod dump & restore helpers.
- `db-dumps/` — local `.dump` files consumed by the restore script.

## Commands

```bash
./launch.sh                       # opens an iTerm2 window with docker + backend + frontend panes

cd backend && docker compose up   # postgres (5432) + mailcatcher (1025 smtp / 1080 web)
cd backend && TZ='UTC' npm run develop   # Strapi on :1337  — TZ=UTC is required, see Dates below
cd frontend && npm run dev        # Next.js on :3000
cd frontend && npm run lint       # ESLint

nvm use 24 && cd backend && node --experimental-strip-types --test 'src/**/*.test.ts'

./scripts/dev/dump-db.sh                       # dump the running container's DB into db-dumps/
./scripts/dev/restore-db.sh --recreate         # restore the latest dump (add -f <file> for a specific one)
```

There is no test framework. A few pure helpers carry a `node --test` self-check next to them
(`backend/src/utils/prepaid-card.test.ts`); `tsconfig.json` excludes `**/*.test.*` from the build.
Everything else is verified by running both servers.

Env files are gitignored; `backend/.env.dev.example` and `.env.prod.example` list the keys.

## Strapi config is committed, not just the code

`strapi-plugin-config-sync` mirrors admin-panel state (user roles, route permissions, content-manager
views, i18n locales) into `backend/config/sync/*.json`. Anything toggled in the Strapi admin UI —
notably granting a role access to a new custom route — only reaches other environments through those files:

```bash
cd backend && npx config-sync export   # after changing permissions/roles in the admin UI
cd backend && npx config-sync import   # after pulling someone else's changes
cd backend && npx config-sync diff
```

Adding a custom route without exporting means it returns 403 everywhere but your machine.

An import overwrites the target environment with whatever the files hold, so anything environment-specific
must stay out of them. `plugin_users-permissions_advanced` (the confirm-email and reset-password redirect
URLs) is listed in `excludedConfig` in [plugins.ts](backend/config/plugins.ts) for that reason — set those
two URLs in each environment's admin panel, they are not versioned. Field-level admin permissions *are*
versioned: a new content-type field stays invisible to the `strapi-editor` role until it is added to that
role's `fields` list, which is a separate export from the content-manager layout.

## Domain model

`CoworkingSpace` → `Service` → `Availability`, with `Booking` and `PrepaidCard` hanging off users.

- **Availability** is a date range plus a `weeklyAvailabilities` JSON blob (`{monday: [{start, end}], …}`),
  a seat count, and a `prepaidCardOnly` flag. The backend only ever matches the *date range*; the weekly
  time slots are expanded client-side (`frontend/models/availability.ts`, `hooks/use-calendar.ts`).
- **Unavailability** belongs to a coworking space and blocks slots across all its services.
- Two roles only: `super_admin` and `coworker` (`RoleType` in [role.ts](frontend/models/role.ts),
  `ADMIN_ROLE_TYPE` in [constants/index.ts](backend/src/api/constants/index.ts)).

## Booking creation goes through one endpoint

`POST /bookings/bulk-create` ([booking.ts](backend/src/api/booking/controllers/booking.ts)) is the validated
path — the frontend never POSTs to the core `bookings` route. It checks, in order: target user (only a
super_admin may book for someone else), unavailability overlap, an availability whose date range contains the
slot, `prepaidCardOnly`, seat count vs. non-cancelled overlapping bookings, and prepaid-card ownership,
balance, paid status and validity window (`src/utils/prepaid-card.ts`, shared with the lifecycle). It then
creates every booking in one transaction, debits the card, and sends a user + admin email.
Any new booking rule belongs here, not in a caller.

## Prepaid-card balance is mutated in two places

`remainingBalance` is a stored number, not a derived one. It is debited in `bulkCreate` and adjusted in
[lifecycles.ts](backend/src/api/booking/content-types/booking/lifecycles.ts) — refunded on cancel/delete,
debited when a card is attached to a booking whose `paymentStatus` is `PENDING`. That lifecycle path is reachable by any coworker
through a plain `PUT /bookings/:id`, so it repeats the ownership, balance and validity checks itself.
Changing the accounting means touching both, or balances drift.

## Authorization pattern

There is no policy layer. Controllers override the core actions and call `isAdminRequest(ctx)`
([constants/index.ts](backend/src/api/constants/index.ts)): true for a `super_admin` user or for a
Settings > API Tokens call (`ctx.state.auth.strategy.name` is `content-api-token`; there is no `ctx.state.user`).
Strapi checks the token's route permissions before the controller, which then treats it as an admin, for reads only:
`booking.update` and `bulkCreate` still require a logged-in user, since they act on that user's cards.

- `booking.findOne` / `update`, `prepaid-card.findOne` — owner-or-admin, else `unauthorized`. Both `findOne` return `this.sanitizeOutput(doc, ctx)`, never the raw document (its populated user holds the password hash and reset tokens).
- `booking.list` (shadows `GET /bookings` from `01-customs.ts`), `prepaid-card.find` — inject `filters.user = user.id`
  for non-admins before calling `super.find`. Coworkers hold `booking.list`, not `booking.find`, so Strapi strips any
  populate of bookings from another content type. Do not grant `booking.find` back to the coworker role.
- `coworking-space.calendar` — masks other users down to first name + last initial for non-admins, and drops
  password and reset/confirmation tokens for admins (it writes `ctx.body` without `sanitize.output`).

One rule is global instead: a `content-api.output` sanitizer registered in [index.ts](backend/src/index.ts)
strips `PRIVATE_USER_FIELDS` (email, username, phone, printerCode) from every user object that is not the
viewer's own, for non-admins, at any populate depth. It only runs on `sanitize.output`, so a custom controller
must return `strapi.contentAPI.sanitize.output` data or mask by hand (see `coworking-space.calendar`). A new sensitive user field goes in that list.
Do not revoke `user.find` from the coworker role to hide users: Strapi then strips every `populate=user` and
rejects `filters[user]`, which breaks the booking form. Instead, [strapi-server.ts](backend/src/extensions/users-permissions/strapi-server.ts)
wraps `user.find` / `user.findOne` so a non-admin only reaches their own account (`GET /users` is ANDed with
`id = me`, `/users/:id` of anyone else is a 404); output masking alone would still leak through filters.

The admin panel has one server-side lock too, a `strapi.documents.use` middleware in the same file: an admin
without the `strapi-super-admin` code (i.e. `strapi-editor`) may only assign the `coworker` role (parsed by
`utils/user-role-input.ts`) and may not update, clone or delete a `super_admin` user. Content API calls pass through.

New endpoints that expose user-scoped data must repeat this check explicitly.

## Custom routes are ordered by filename

Strapi loads route files alphabetically, so custom routes live in `01-customs.ts` and the core router in
`02-core.ts` (`booking`, `coworking-space`). A custom path such as `/coworking-spaces/:id/calendar`
registered after the core router is shadowed by the core `:id` handler. Keep the numeric prefixes.

## Dates and timezone

Strapi `date` columns (`validFrom`, `expirationDate`, availability `startDate`/`endDate`) store the literal
`YYYY-MM-DD` prefix of whatever string is sent and read back as raw strings — no timezone conversion.
Compare those lexicographically rather than reaching for date arithmetic, and send date-only strings.
`datetime` columns (booking `startDate`/`endDate`) are real timestamps; the server must run with `TZ=UTC`
(set in `backend/Dockerfile` and `launch.sh`) for them to line up with production.

Moment is imported from `@/lib/moment` on the frontend, which sets the `fr` locale globally.

## hCaptcha

The users-permissions extension ([strapi-server.ts](backend/src/extensions/users-permissions/strapi-server.ts))
injects a verification middleware onto `/auth/local/register`, `/auth/forgot-password`,
`/auth/reset-password` and `/auth/send-email-confirmation`, reading an `x-hcaptcha-token` header. Login
(`/auth/local`) is left out on purpose and relies on the plugin's built-in rate limit. The same
file also adds `PUT /users/me`, which only accepts `UPDATABLE_ME_FIELDS` (first name, last name, phone).
To disable it locally both sides must agree: `HCAPTCHA_DISABLED=true` (backend) and
`NEXT_PUBLIC_HCAPTCHA_DISABLED=true` (frontend).

## Emails

EJS templates in `backend/emails/`, rendered by `src/utils/render-template.ts`. Nodemailer → mailcatcher in
development, Mailgun in production (`config/env/*/plugins.ts`). A cron in
[cron-tasks.ts](backend/config/cron-tasks.ts) runs every 15 minutes and mails an admin summary of bookings
cancelled by hand in the last 15 minutes that had no prepaid card (`bookingStatus` and `paymentStatus` both
`CANCELLED`; the lifecycle sets `REFUNDED` instead when a card paid). Nothing auto-cancels.

## Frontend runtime env

The image is built once and configured at boot: `next-runtime-env` is used, so read public vars through
`env("NEXT_PUBLIC_…")` in [config/site.ts](frontend/config/site.ts) rather than `process.env`, and keep
`<PublicEnvScript />` in the root layout.

## Deploy

Pushing to `main` triggers [docker-build-push.yml](.github/workflows/docker-build-push.yml): it bumps a
`vX.Y.Z` git tag, builds and pushes `ghcr.io/corentingiraud/take-a-seat:{backend,frontend}-latest`, then
SSHes to the host to flip Caddy into maintenance mode, `docker compose -f docker-compose.prod.yml pull && up -d`,
and flip back.

## Conventions

User-facing copy (UI strings, emails, toasts) is French. Code, identifiers, comments and commit messages
are English.

## This repository is public

Never commit, push or paste production data anywhere in it — that includes issue and PR bodies, commit
messages, test fixtures and `db-dumps/`. Real user names, emails, phone numbers and booking history stay
out. Reproduce bugs with made-up data or anonymised IDs.
