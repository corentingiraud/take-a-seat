export const ADMIN_ROLE_TYPE = "super_admin";

// Strategy name of a Settings > API Tokens call: 'content-api-token' since Strapi 5.x
// introduced admin tokens, 'api-token' before.
const API_TOKEN_STRATEGIES = ["content-api-token", "api-token"];

// True for a super_admin user or an API token call. Strapi has already checked the
// token's permissions on the route, so the controller treats it as an admin: no
// `user` filter, no ownership check, no masking. Use it for reads only; actions that
// act on behalf of a user (booking update, bulkCreate) keep requiring ctx.state.user.
export const isAdminRequest = (ctx: any): boolean =>
  API_TOKEN_STRATEGIES.includes(ctx?.state?.auth?.strategy?.name) ||
  ctx?.state?.user?.role?.type === ADMIN_ROLE_TYPE;
