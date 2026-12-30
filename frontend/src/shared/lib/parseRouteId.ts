/** Largest value of a PostgreSQL integer column, the type of every entity id. */
export const maxRouteId = 2_147_483_647;

const routeIdPattern = /^[1-9][0-9]{0,9}$/;

/**
 * Parses a numeric id from the URL (`/admin/users/1`). Returns null for anything else, such as
 * "abc", "0", "01", "1.5", "1e3", " 1", an old UUID link or a value above the INT range, so the
 * page can show "not found" without calling the API. Number() and parseInt() alone are not
 * enough: Number("1e3") is 1000 and parseInt("123e4567-…") is 123.
 */
export function parseRouteId(value: string | undefined): number | null {
  if (value === undefined || !routeIdPattern.test(value)) {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) && id <= maxRouteId ? id : null;
}
