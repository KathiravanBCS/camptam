/** A request URL for the logs: the path only, because query strings can hold sign-in codes and tokens. */
export function withoutQueryString(
  url: string | undefined,
): string | undefined {
  return url?.split('?')[0];
}
