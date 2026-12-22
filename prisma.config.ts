import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// The CLI no longer reads .env by itself. Variables already set win over it.
config({ quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Migrations need the direct connection. Empty is fine for `prisma
    // generate`, which runs on install without a database.
    url: process.env.POSTGRES_URL_NON_POOLING ?? '',
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
