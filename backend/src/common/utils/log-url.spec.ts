import { withoutQueryString } from './log-url';

describe('withoutQueryString', () => {
  it('drops the query string', () => {
    expect(
      withoutQueryString(
        '/api/mailboxes/microsoft/callback?code=abc&state=xyz',
      ),
    ).toBe('/api/mailboxes/microsoft/callback');
  });

  it('keeps a URL without a query and tolerates undefined', () => {
    expect(withoutQueryString('/api/contacts')).toBe('/api/contacts');
    expect(withoutQueryString(undefined)).toBeUndefined();
  });
});
