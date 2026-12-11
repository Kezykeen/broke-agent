// Postgres connection for system tables and wallet books. Reads POSTGRES_URL.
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

/**
 * Pool sizes are kept small on purpose: Supabase's session pooler allows 15
 * clients per database in total, shared by the worker, the dev server and any
 * CLI run. Override with PG_POOL_MAX (app queries) or PGBOSS_POOL_MAX (pg-boss).
 */
export function poolMax(envName: string, fallback: number): number {
  const n = Number(process.env[envName]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function getPgDb(): NodePgDatabase<PgSchema> {
  if (db) return db;
  pool = new pg.Pool({ connectionString: getPostgresUrl(), max: poolMax('PG_POOL_MAX', 3) });
  db = drizzle(pool, { schema });
  return db;
}

export async function closePgDb(): Promise<void> {
  await pool?.end();
  pool = null;
  db = null;
}
