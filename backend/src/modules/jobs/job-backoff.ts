/** Wait before attempt number `attempt` (1 = first retry): exponential, capped, with full jitter. */
export function backoffDelayMs(
  attempt: number,
  random: () => number = Math.random,
  baseMs = 5_000,
  capMs = 15 * 60_000,
): number {
  const ceiling = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt - 1));

  return Math.floor(random() * ceiling);
}

/** A handler throws this when the other side said "wait" (HTTP 429 or 503 with Retry-After). */
export class RetryLaterError extends Error {
  constructor(
    message: string,
    readonly delayMs: number,
  ) {
    super(message);
  }
}

/** A handler throws this when trying again cannot help (the job goes straight to the dead list). */
export class PermanentJobError extends Error {}
