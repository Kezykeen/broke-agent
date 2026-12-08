import { createClient, type Client } from '@libsql/client'
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as schema from './schema.ts'

export type AppDb = LibSQLDatabase<typeof schema>

let client: Client | null = null
let db: AppDb | null = null
let migrated = false

function defaultDatabaseUrl(): string {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../..',
  )
  // libsql file URLs need an absolute path
  return `file:${path.join(root, 'data', 'broke-agent.db')}`
}

export function getDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL?.trim()
  if (fromEnv) return fromEnv
  // Vercel has no durable local disk — require Turso (or any libsql URL).
  if (process.env.VERCEL) {
    throw new Error(
      'DATABASE_URL is required on Vercel (set a Turso libsql:// URL + DATABASE_AUTH_TOKEN)',
    )
  }
  return defaultDatabaseUrl()
}

export function getDb(): AppDb {
  if (db) return db
  const url = getDatabaseUrl()
  client = createClient({
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  })
  db = drizzle(client, { schema })
  return db
}

/** Idempotent schema bootstrap (local file + remote libsql/Turso). */
export async function ensureDbSchema(): Promise<void> {
  if (migrated) return
  // Ensure drizzle client exists first
  getDb()
  const c = client!
  await c.execute(`
    CREATE TABLE IF NOT EXISTS books (
      user_id TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      watched_symbols TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    )
  `)
  migrated = true
  try {
    const { migrateLegacyBookFiles } = await import('./migrateLegacy.ts')
    await migrateLegacyBookFiles()
  } catch {
    /* optional legacy import */
  }
}

export { schema }
