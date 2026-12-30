/** BIGINT columns come back from Prisma as bigint; the API speaks plain numbers (ids stay below 2^53). */
export function toNumber(value: bigint): number;
export function toNumber(value: bigint | null): number | null;
export function toNumber(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}
