// Postgres connection for the system tables. Reads POSTGRES_URL, which is kept
// apart from DATABASE_URL (PeeKay's libsql/Turso books store).
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema.ts';

export type PgSchema = typeof schema;

/**
 * Any Postgres-backed drizzle database: the real server (node-postgres) or the
 * in-process PGlite used by tests. Research and decision code take this type.
 */
export type SystemDb = PgDatabase<PgQueryResultHKT, PgSchema>;

let pool: pg.Pool | null = null;
let db: NodePgDatabase<PgSchema> | null = null;

export function getPostgresUrl(): string {
  const url = process.env.POSTGRES_URL?.trim();
  if (!url) throw new Error('POSTGRES_URL is not set (a postgres:// connection string)');
  return url;
}

export function getPgDb(): NodePgDatabase<PgSchema> {
  if (db) return db;
  pool = new pg.Pool({ connectionString: getPostgresUrl(), max: 5 });
  db = drizzle(pool, { schema });
  return db;
}

export async function closePgDb(): Promise<void> {
  await pool?.end();
  pool = null;
  db = null;
}
