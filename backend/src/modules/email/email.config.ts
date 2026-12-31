import { registerAs } from '@nestjs/config';

export const emailConfig = registerAs('email', () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const master = process.env.CREDENTIALS_ENCRYPTION_KEY;

  if (isProduction && (!master || master.length < 32)) {
    throw new Error(
      'CREDENTIALS_ENCRYPTION_KEY must be set (at least 32 characters) to store provider credentials',
    );
  }

  const previousKeys = (process.env.CREDENTIALS_ENCRYPTION_KEYS_PREVIOUS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const at = entry.indexOf(':');

      if (at < 1 || entry.length - at - 1 < 32) {
        throw new Error(
          'CREDENTIALS_ENCRYPTION_KEYS_PREVIOUS must look like id:secret,id:secret (secrets of at least 32 characters)',
        );
      }

      return { id: entry.slice(0, at), secret: entry.slice(at + 1) };
    });

  return {
    // Outside production a key is derived from the JWT secret so a fresh checkout works.
    masterKey: master ?? `dev-only:${process.env.JWT_SECRET ?? ''}`,
    // Names the current key inside every encrypted value, so old keys can be retired one at a time.
    keyId: process.env.CREDENTIALS_ENCRYPTION_KEY_ID ?? 'k1',
    previousKeys,
    // Where the internet reaches this API, including the /api prefix (links in emails, webhook URLs).
    publicApiUrl: (
      process.env.PUBLIC_API_URL ?? 'http://localhost:8050/api'
    ).replace(/\/+$/, ''),
    brevoApiUrl: process.env.BREVO_API_URL ?? 'https://api.brevo.com/v3',
    // Set to "true" to stop this instance from sending campaigns (tests, one-off scripts).
    workerDisabled: process.env.CAMPAIGN_WORKER_DISABLED === 'true',
    workerIntervalMs: Number(process.env.CAMPAIGN_WORKER_INTERVAL_MS ?? 15000),
  };
});
