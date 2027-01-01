/** What the user is told after a failed Microsoft sign-in. The codes are part of the URL, so they carry no detail. */
export const MicrosoftConnectError = {
  ConsentDenied: 'consent_denied',
  AdminConsentRequired: 'admin_consent_required',
  ConditionalAccess: 'conditional_access_blocked',
  SessionExpired: 'session_expired',
  UnsupportedAccount: 'unsupported_account',
  InvalidRequest: 'invalid_request',
  NotConfigured: 'not_configured',
  ClientSecretInvalid: 'client_secret_invalid',
  ClientSecretExpired: 'client_secret_expired',
  AppAccountTypes: 'app_account_types',
  RedirectUriMismatch: 'redirect_uri_mismatch',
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

  if (/AADSTS7000215\b/.test(text)) {
    return MicrosoftConnectError.ClientSecretInvalid;
  }

  if (/AADSTS7000222\b/.test(text)) {
    return MicrosoftConnectError.ClientSecretExpired;
  }

  if (
    /AADSTS(50011|900971)\b/.test(text) ||
    error === 'redirect_uri_mismatch'
  ) {
    return MicrosoftConnectError.RedirectUriMismatch;
  }

  if (
    /AADSTS(700016|700025|700054)\b/.test(text) ||
    error === 'unauthorized_client'
  ) {
    return MicrosoftConnectError.AppAccountTypes;
  }

  if (/AADSTS(50020|50194|50196|50059|90002)\b/.test(text)) {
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

export interface MicrosoftFailureDetails {
  /** MSAL's or Microsoft's error name, for example `invalid_client` or `ServerError`. Never contains secrets. */
  name: string;
  /** The AADSTS number (for example `AADSTS7000215`), or null when Microsoft sent none. */
  aadstsCode: string | null;
}

/** The error name and AADSTS number of a failed sign-in. Only these two values are safe to log: the message can quote request details. */
export function describeMicrosoftFailure(
  error: unknown,
): MicrosoftFailureDetails {
  const fields = error as {
    name?: unknown;
    errorCode?: unknown;
    message?: unknown;
  } | null;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const errorCode = text(fields?.errorCode);
  const name = errorCode || text(fields?.name) || 'unknown_error';
  const aadstsCode =
    `${errorCode} ${text(fields?.message)}`.match(/AADSTS\d+/)?.[0] ?? null;

  return { name: name.replace(/[^\w.-]/g, '').slice(0, 80), aadstsCode };
}

/** The text the classifier reads: only Microsoft's error name and code, not the whole message. */
export function failureClassifierText(error: unknown): {
  error: string | undefined;
  description: string | undefined;
} {
  const { name, aadstsCode } = describeMicrosoftFailure(error);

  return { error: name, description: aadstsCode ?? undefined };
}
