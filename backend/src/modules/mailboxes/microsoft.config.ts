import { registerAs } from '@nestjs/config';

/** Scopes asked at the first connection: the smallest set the mailbox features need (see the plan, section 2). */
export const defaultMicrosoftScopes = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'User.Read',
  'Mail.Read',
  // Drafts (the safe draft-then-send path) need Mail.ReadWrite.
  'Mail.ReadWrite',
  'Mail.Send',
];

/** Microsoft's fixed tenant id for personal accounts (Outlook.com, Hotmail). */
export const personalAccountTenantId = '9188040d-6c67-4c5b-b112-36a304b66dad';

/**
 * MICROSOFT_AUTHORITY is `common` (work, school and personal accounts) or `organizations` (work and school
 * only). A single tenant id is not accepted: customers come from many tenants. With no MICROSOFT_CLIENT_ID
 * the mailbox features are switched off and the rest of the API works as before.
 */
export const microsoftConfig = registerAs('microsoft', () => {
  const authority = process.env.MICROSOFT_AUTHORITY ?? 'common';

  if (!['common', 'organizations'].includes(authority)) {
    throw new Error('MICROSOFT_AUTHORITY must be common or organizations');
  }

  const clientId = process.env.MICROSOFT_CLIENT_ID ?? '';
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET ?? '';
  const publicApiUrl = (
    process.env.PUBLIC_API_URL ?? 'http://localhost:8050/api'
  ).replace(/\/+$/, '');
  const redirectUri =
    process.env.MICROSOFT_REDIRECT_URI ??
    `${publicApiUrl}/mailboxes/microsoft/callback`;
  const frontendUrl = (
    process.env.FRONTEND_URL ??
    (process.env.CORS_ORIGINS ?? '').split(',')[0]?.trim() ??
    ''
  ).replace(/\/+$/, '');
  const isProduction = process.env.NODE_ENV === 'production';

  if (clientId && !clientSecret) {
    throw new Error(
      'MICROSOFT_CLIENT_SECRET is required with MICROSOFT_CLIENT_ID',
    );
  }

  if (clientId && isProduction) {
    if (!redirectUri.startsWith('https://')) {
      throw new Error('MICROSOFT_REDIRECT_URI must be https in production');
    }

    if (!frontendUrl.startsWith('https://')) {
      throw new Error('FRONTEND_URL must be https in production');
    }
  }

  const scopes = (
    process.env.MICROSOFT_SCOPES ?? defaultMicrosoftScopes.join(' ')
  )
    .split(/[\s,]+/)
    .filter(Boolean);

  return {
    enabled: clientId !== '' && clientSecret !== '',
    clientId,
    clientSecret,
    authority,
    allowPersonalAccounts: authority === 'common',
    redirectUri,
    frontendUrl: frontendUrl || 'http://localhost:3030',
    scopes,
    // Where Microsoft sends change notifications. Must be public https (Microsoft checks it when subscribing).
    webhookBaseUrl: (
      process.env.MICROSOFT_WEBHOOK_URL ?? `${publicApiUrl}/webhooks/microsoft`
    ).replace(/\/+$/, ''),
  };
});
