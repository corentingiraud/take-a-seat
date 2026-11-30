const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const HOUR_MS = 1000 * 60 * 60;

type TimeSlot = { start: string; end: string };

export type SeatAvailability = {
  startDate: string; // 'YYYY-MM-DD', Strapi `date` column
  endDate: string;
  weeklyAvailabilities: Partial<Record<string, TimeSlot[]>> | null;
  numberOfSeats: number;
};

/** Closed period as UTC epoch milliseconds. */
export type Closure = { start: number; end: number };

const parisWallFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Paris wall-clock time ('HH:mm') on a 'YYYY-MM-DD' day -> UTC epoch ms. */
export function parisToUtc(day: string, time: string): number {
  const [y, mo, d] = day.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(parisWallFormatter.formatToParts(guess).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return guess - (wall - guess);
}

/** Every 'YYYY-MM-DD' day from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  for (let day = from; day <= to; day = cursor.toISOString().slice(0, 10)) {
    days.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/**
 * Seat-hours a service offers over `days`. Same rule as bulkCreate: on each day the
 * first availability (by id) whose date range holds the day applies, so overlapping
 * availabilities are not counted twice. Closures (coworking-space unavailabilities)
 * are subtracted from the opening slots.
 */
export function availableSeatHours(
  availabilities: SeatAvailability[],
  closures: Closure[],
  days: string[],
): number {
  let total = 0;

  for (const day of days) {
    const av = availabilities.find((a) => a.startDate <= day && day <= a.endDate);
    if (!av) continue;

    for (const slot of av.weeklyAvailabilities?.[DAY_NAMES[weekdayOf(day)]] ?? []) {
      const start = parisToUtc(day, slot.start);
      const end = parisToUtc(day, slot.end);
      // ponytail: overlapping closures are subtracted twice, clamped at 0. Merge them if that ever happens.
      const closed = closures.reduce(
        (sum, c) => sum + Math.max(0, Math.min(end, c.end) - Math.max(start, c.start)),
        0,
      );
      total += (Math.max(0, end - start - closed) / HOUR_MS) * av.numberOfSeats;
    }
  }

  return total;
}
