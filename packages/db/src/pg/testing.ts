// In-process Postgres for tests (PGlite: real Postgres compiled to WebAssembly).
// No server or Docker needed; each call gets a fresh, migrated, empty database.
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { SystemDb } from './client.ts';
import { MIGRATIONS_DIR } from './paths.ts';
import * as schema from './schema.ts';

export async function createTestDb(): Promise<{ db: SystemDb; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return { db: db as unknown as SystemDb, close: () => client.close() };
}
