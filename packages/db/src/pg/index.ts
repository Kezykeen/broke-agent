// Entry point: import from '@broke-agent/db/pg'.
// Default '@broke-agent/db' is wallet books on the same Postgres.
export * from './schema.ts';
export { closePgDb, getPgDb, getPostgresUrl, poolMax, type PgSchema, type SystemDb } from './client.ts';
export { MIGRATIONS_DIR } from './paths.ts';
export { openSystemDb } from './open.ts';
