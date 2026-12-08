export { books, type BookRow } from './schema'
export {
  getDb,
  getDatabaseUrl,
  ensureDbSchema,
  type AppDb,
} from './client'
export {
  readBookRecord,
  writeBookRecord,
  normalizeUserId,
  type BookRecord,
} from './books'
export { migrateLegacyBookFiles } from './migrateLegacy'
