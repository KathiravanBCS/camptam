import { registerAs } from '@nestjs/config';

export const authConfig = registerAs('auth', () => {
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters');
  }

  return {
    jwtSecret,
    accessTokenTtlSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 86400),
  };
});
