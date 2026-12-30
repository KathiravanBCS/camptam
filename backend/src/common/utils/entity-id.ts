/** Largest value of a PostgreSQL integer column, the type of every entity id. */
export const maxEntityId = 2_147_483_647;

// A positive decimal integer with no sign, no leading zero and at most 10 digits. Without the `m`
// flag, `$` only matches at the very end, so a trailing newline is rejected too.
const entityIdPattern = /^[1-9][0-9]{0,9}$/;

/**
 * Parses an entity id written as a decimal string, such as a route parameter or a JWT subject
 * ("1", "42"). Returns null for anything else: other types, empty strings, whitespace, signs,
 * leading zeros, decimals, exponents ("1e3"), hex ("0x1"), non-ASCII digits, UUIDs and values
 * above the INT range.
 *
 * Never use parseInt() or Number() on an untrusted id without this check: parseInt("123e4567-…")
 * is 123 and Number(" 1") is 1.
 */
export function parseEntityId(value: unknown): number | null {
  if (typeof value !== 'string' || !entityIdPattern.test(value)) {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) && id <= maxEntityId ? id : null;
}
