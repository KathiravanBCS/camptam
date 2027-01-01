import {
  isValidSchedule,
  isValidTimeZone,
  nextOccurrence,
} from './automation-schedule';

describe('automation schedule', () => {
  it('finds the next daily run in the automation’s own time zone', () => {
    // 09:00 in Kolkata (UTC+5:30) is 03:30 UTC.
    const next = nextOccurrence(
      { type: 'daily', time: '09:00' },
      'Asia/Kolkata',
      new Date('2027-01-01T02:00:00Z'),
    );

    expect(next.toISOString()).toBe('2027-01-01T03:30:00.000Z');
  });

  it('moves to the next day once today’s time has passed', () => {
    const next = nextOccurrence(
      { type: 'daily', time: '09:00' },
      'Asia/Kolkata',
      new Date('2027-01-01T03:30:00Z'),
    );

    expect(next.toISOString()).toBe('2027-01-02T03:30:00.000Z');
  });

  it('finds the next chosen weekday', () => {
    // 1 Jan 2027 is a Friday; Monday is 4 Jan.
    const next = nextOccurrence(
      { type: 'weekly', weekday: 1, time: '10:00' },
      'Asia/Kolkata',
      new Date('2027-01-01T12:00:00Z'),
    );

    expect(next.toISOString()).toBe('2027-01-04T04:30:00.000Z');
  });

  it('follows daylight saving time', () => {
    // New York is UTC-5 in winter, UTC-4 from 14 March 2027.
    const winter = nextOccurrence(
      { type: 'daily', time: '09:00' },
      'America/New_York',
      new Date('2027-03-01T00:00:00Z'),
    );
    const summer = nextOccurrence(
      { type: 'daily', time: '09:00' },
      'America/New_York',
      new Date('2027-03-20T00:00:00Z'),
    );

    expect(winter.toISOString()).toBe('2027-03-01T14:00:00.000Z');
    expect(summer.toISOString()).toBe('2027-03-20T13:00:00.000Z');
  });

  it('checks schedules and zones', () => {
    expect(isValidSchedule({ type: 'daily', time: '24:00' })).toBe(false);
    expect(isValidSchedule({ type: 'weekly', time: '09:00' })).toBe(false);
    expect(isValidSchedule({ type: 'weekly', time: '09:00', weekday: 7 })).toBe(
      false,
    );
    expect(isValidSchedule({ type: 'weekly', time: '09:00', weekday: 0 })).toBe(
      true,
    );
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
  });
});
