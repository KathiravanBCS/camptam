export interface Schedule {
  type: 'daily' | 'weekly';
  /** Local time in the automation's time zone, "HH:mm". */
  time: string;
  /** 0 (Sunday) to 6, for weekly. */
  weekday?: number;
}

export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });

    return true;
  } catch {
    return false;
  }
}

export function isValidSchedule(value: unknown): value is Schedule {
  const schedule = value as Schedule;

  return (
    typeof schedule === 'object' &&
    schedule !== null &&
    (schedule.type === 'daily' || schedule.type === 'weekly') &&
    typeof schedule.time === 'string' &&
    timePattern.test(schedule.time) &&
    (schedule.type === 'daily' ||
      (Number.isInteger(schedule.weekday) &&
        (schedule.weekday as number) >= 0 &&
        (schedule.weekday as number) <= 6))
  );
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
}

function localParts(date: Date, zone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
      get('weekday'),
    ),
  };
}

/** How far ahead of UTC the zone is at this moment, in minutes. */
function offsetMinutes(date: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );

  return Math.round(
    (asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000,
  );
}

/** The UTC moment when a wall clock in `zone` shows this date and time. */
export function zonedToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  zone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let result = guess - offsetMinutes(new Date(guess), zone) * 60_000;
  // The offset can differ at the moment we landed on (a daylight saving change): correct once more.
  result = guess - offsetMinutes(new Date(result), zone) * 60_000;

  return new Date(result);
}

/** The first run strictly after `after`. */
export function nextOccurrence(
  schedule: Schedule,
  zone: string,
  after: Date,
): Date {
  const [hour, minute] = schedule.time.split(':').map(Number);
  const base = localParts(after, zone);

  for (let add = 0; add <= 8; add++) {
    const day = new Date(Date.UTC(base.year, base.month - 1, base.day + add));
    const weekday = (base.weekday + add) % 7;

    if (schedule.type === 'weekly' && weekday !== schedule.weekday) continue;

    const candidate = zonedToUtc(
      day.getUTCFullYear(),
      day.getUTCMonth() + 1,
      day.getUTCDate(),
      hour,
      minute,
      zone,
    );

    if (candidate.getTime() > after.getTime()) return candidate;
  }

  throw new Error('No next run found');
}
