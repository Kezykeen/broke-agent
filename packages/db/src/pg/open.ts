// Open the system database and bring it up to date.
//   POSTGRES_URL set  -> a real Postgres server (needed for the pg-boss worker)
//   PGLITE_DIR set    -> PGlite saved in that folder: real Postgres in-process,
//                        good for trying the pipeline locally with no install
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { closePgDb, getPgDb, type SystemDb } from './client.ts';
import { MIGRATIONS_DIR } from './paths.ts';
import * as schema from './schema.ts';

export async function openSystemDb(): Promise<{ db: SystemDb; kind: 'postgres' | 'pglite'; close: () => Promise<void> }> {
  if (process.env.POSTGRES_URL?.trim()) {
    const db = getPgDb();
    await migratePg(db, { migrationsFolder: MIGRATIONS_DIR });
    return { db: db as unknown as SystemDb, kind: 'postgres', close: closePgDb };
  }
  const dir = process.env.PGLITE_DIR?.trim();
  if (dir) {
    const client = new PGlite(dir, { extensions: { vector } });
    const db = drizzlePglite(client, { schema });
    await migratePglite(db, { migrationsFolder: MIGRATIONS_DIR });
    return { db: db as unknown as SystemDb, kind: 'pglite', close: () => client.close() };
  }
  throw new Error('Set POSTGRES_URL (a postgres:// URL) or PGLITE_DIR (a folder for a local PGlite database)');
}
