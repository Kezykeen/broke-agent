// drizzle-kit config for the Postgres system schema. `yarn workspace @broke-agent/db db:generate`
// writes SQL migrations into ./migrations-pg; no database connection is needed for that step.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/pg/schema.ts',
  out: './migrations-pg',
  dbCredentials: { url: process.env.POSTGRES_URL ?? '' },
});
