// Applies ./migrations-pg to the database at POSTGRES_URL.
// Run: POSTGRES_URL=postgres://... yarn workspace @broke-agent/db db:migrate
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closePgDb, getPgDb } from './client.ts';
import { MIGRATIONS_DIR } from './paths.ts';

await migrate(getPgDb(), { migrationsFolder: MIGRATIONS_DIR });
await closePgDb();
console.log('postgres migrations applied');
