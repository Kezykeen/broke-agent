/**
 * Book persistence — backed by @broke-agent/db (libsql / Turso).
 * Local default: file:data/broke-agent.db
 * Production: set DATABASE_URL (+ optional DATABASE_AUTH_TOKEN).
 */
export {
  readBookRecord,
  writeBookRecord,
  normalizeUserId,
  type BookRecord,
} from '@broke-agent/db'
