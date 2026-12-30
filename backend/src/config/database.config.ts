import { registerAs } from '@nestjs/config';

export const databaseConfig = registerAs('database', () => {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error('DATABASE_URL is not set');
  }

  if (
    process.env.NODE_ENV === 'production' &&
    /[?&]sslmode=(disable|allow|prefer)(&|$)/i.test(url)
  ) {
    throw new Error(
      'DATABASE_URL must use sslmode=require (or verify-full) in production',
    );
  }

  return { url };
});
