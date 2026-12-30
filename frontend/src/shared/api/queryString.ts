type QueryValue = string | number | boolean | null | undefined;

/**
 * Appends `params` to an endpoint as a query string: `withQuery('/products', { page: 2, q: '' })`
 * is `/products?page=2`. Empty values (undefined, null and empty strings) are left out, so a
 * query object can be passed as it is. Numbers keep their value, including 0, and values are
 * encoded. Returns the endpoint unchanged when nothing is left.
 */
export function withQuery<T extends { [K in keyof T]: QueryValue }>(endpoint: string, params: T) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries<QueryValue>(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }

  const query = search.toString();

  return query ? `${endpoint}?${query}` : endpoint;
}
