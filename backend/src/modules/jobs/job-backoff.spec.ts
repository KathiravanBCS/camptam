import { backoffDelayMs } from './job-backoff';

describe('backoffDelayMs', () => {
  it('grows exponentially up to the cap, with full jitter', () => {
    expect(backoffDelayMs(1, () => 1, 1000, 60_000)).toBe(1000);
    expect(backoffDelayMs(3, () => 1, 1000, 60_000)).toBe(4000);
    expect(backoffDelayMs(20, () => 1, 1000, 60_000)).toBe(60_000);
    expect(backoffDelayMs(3, () => 0, 1000, 60_000)).toBe(0);
  });
});
