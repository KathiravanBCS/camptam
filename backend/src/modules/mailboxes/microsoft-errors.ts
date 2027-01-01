/** What the user is told after a failed Microsoft sign-in. The codes are part of the URL, so they carry no detail. */
export const MicrosoftConnectError = {
  ConsentDenied: 'consent_denied',
  AdminConsentRequired: 'admin_consent_required',
  ConditionalAccess: 'conditional_access_blocked',
  SessionExpired: 'session_expired',
  UnsupportedAccount: 'unsupported_account',
  InvalidRequest: 'invalid_request',
  NotConfigured: 'not_configured',
  SignInFailed: 'sign_in_failed',
} as const;

export type MicrosoftConnectError =
  (typeof MicrosoftConnectError)[keyof typeof MicrosoftConnectError];

/** Maps the `error` and `error_description` Microsoft sends back to one of our codes. */
export function classifyMicrosoftError(
  error: string | undefined,
  description: string | undefined,
): MicrosoftConnectError {
  const text = `${error ?? ''} ${description ?? ''}`;

  if (/AADSTS65004\b/.test(text)) return MicrosoftConnectError.ConsentDenied;

  if (/AADSTS(65001|90094|90095|650057)\b/.test(text)) {
    return MicrosoftConnectError.AdminConsentRequired;
  }

  if (/AADSTS(53000|53001|53003|53004|50158)\b/.test(text)) {
    return MicrosoftConnectError.ConditionalAccess;
  }

  if (/AADSTS(50020|50194|50196|700016|50059|90002)\b/.test(text)) {
    return MicrosoftConnectError.UnsupportedAccount;
  }

  if (error === 'access_denied') return MicrosoftConnectError.ConsentDenied;

  if (
    error === 'interaction_required' ||
    error === 'login_required' ||
    /AADSTS(50058|50076|50078|70043)\b/.test(text)
  ) {
    return MicrosoftConnectError.SessionExpired;
  }

  return MicrosoftConnectError.SignInFailed;
}
