/**
 * Book persistence — backed by @broke-agent/db (Postgres via POSTGRES_URL).
 */
export {
  readBookRecord,
  writeBookRecord,
  normalizeUserId,
  type BookRecord,
} from '@broke-agent/db'
