import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

const logger = new Logger('Database');

/**
 * The PostgreSQL driver adapter shared by the API and the command-line scripts.
 *
 * - `connectionTimeoutMillis`: a scale-to-zero database (Neon's free plan suspends after 5 idle
 *   minutes) needs a few seconds to wake up, and the driver would otherwise wait forever.
 * - `onPoolError` / `onConnectionError`: the server drops idle connections when it suspends. Without
 *   a listener, node-postgres turns that into an unhandled 'error' event and the process crashes.
 */
export function createPgAdapter(connectionString: string): PrismaPg {
  return new PrismaPg(
    { connectionString, max: 10, connectionTimeoutMillis: 30_000 },
    {
      onPoolError: (error) =>
        logger.warn(`Idle database connection dropped: ${error.message}`),
      onConnectionError: (error) =>
        logger.warn(`Database connection error: ${error.message}`),
    },
  );
}
