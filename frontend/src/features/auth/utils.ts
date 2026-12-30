/**
 * Where to go after signing in: the `redirect` parameter when it is a path inside this app,
 * otherwise the dashboard. Anything else (`https://…`, `//evil.example`) is ignored so the sign-in
 * page can never send someone to another site.
 */
export function getRedirectPath(searchParams: URLSearchParams): string {
  const redirect = searchParams.get('redirect');

  return redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/';
}
