import {
  classifyMicrosoftError,
  describeMicrosoftFailure,
  MicrosoftConnectError,
} from './microsoft-errors';

describe('classifyMicrosoftError', () => {
  const cases: Array<[string | undefined, string | undefined, string]> = [
    [
      'access_denied',
      'AADSTS65004: The user declined to consent',
      MicrosoftConnectError.ConsentDenied,
    ],
    ['access_denied', undefined, MicrosoftConnectError.ConsentDenied],
    [
      'consent_required',
      'AADSTS65001: The user or administrator has not consented',
      MicrosoftConnectError.AdminConsentRequired,
    ],
    [
      'access_denied',
      'AADSTS90094: Admin consent is required',
      MicrosoftConnectError.AdminConsentRequired,
    ],
    [
      'access_denied',
      'AADSTS53003: Access has been blocked by Conditional Access policies',
      MicrosoftConnectError.ConditionalAccess,
    ],
    [
      'invalid_request',
      'AADSTS50020: User account from another identity provider does not exist in tenant',
      MicrosoftConnectError.UnsupportedAccount,
    ],
    [
      'interaction_required',
      'AADSTS50076: MFA required',
      MicrosoftConnectError.SessionExpired,
    ],
    [
      'invalid_client',
      'AADSTS7000215: Invalid client secret provided.',
      MicrosoftConnectError.ClientSecretInvalid,
    ],
    [
      'invalid_client',
      'AADSTS7000222: The provided client secret keys are expired.',
      MicrosoftConnectError.ClientSecretExpired,
    ],
    [
      'invalid_request',
      'AADSTS50011: The redirect URI does not match',
      MicrosoftConnectError.RedirectUriMismatch,
    ],
    [
      'invalid_request',
      'AADSTS900971: No reply address provided.',
      MicrosoftConnectError.RedirectUriMismatch,
    ],
    [
      'unauthorized_client',
      'The client is not authorized for personal accounts',
      MicrosoftConnectError.AppAccountTypes,
    ],
    [
      'invalid_request',
      'AADSTS700016: Application was not found in the directory',
      MicrosoftConnectError.AppAccountTypes,
    ],
    ['server_error', 'something else', MicrosoftConnectError.SignInFailed],
  ];

  it.each(cases)('%s / %s -> %s', (error, description, expected) => {
    expect(classifyMicrosoftError(error, description)).toBe(expected);
  });
});

describe('describeMicrosoftFailure', () => {
  it('keeps only the error name and the AADSTS number', () => {
    const error = Object.assign(
      new Error(
        'invalid_client: AADSTS7000215: Invalid client secret. Trace ID: abc',
      ),
      { errorCode: 'invalid_client' },
    );

    expect(describeMicrosoftFailure(error)).toEqual({
      name: 'invalid_client',
      aadstsCode: 'AADSTS7000215',
    });
  });

  it('copes with errors that are not from Microsoft', () => {
    expect(describeMicrosoftFailure(new TypeError('fetch failed'))).toEqual({
      name: 'TypeError',
      aadstsCode: null,
    });
    expect(describeMicrosoftFailure('oops')).toEqual({
      name: 'unknown_error',
      aadstsCode: null,
    });
  });
});
