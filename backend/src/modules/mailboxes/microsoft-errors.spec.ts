import {
  classifyMicrosoftError,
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
    ['server_error', 'something else', MicrosoftConnectError.SignInFailed],
  ];

  it.each(cases)('%s / %s -> %s', (error, description, expected) => {
    expect(classifyMicrosoftError(error, description)).toBe(expected);
  });
});
