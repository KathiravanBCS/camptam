import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection; the running app uses DATABASE_URL (pooled).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
});
