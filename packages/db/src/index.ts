export { books, type BookRow } from './schema.ts'
export {
  getDb,
  getDatabaseUrl,
  ensureDbSchema,
  type AppDb,
} from './client.ts'
export {
  readBookRecord,
  writeBookRecord,
  normalizeUserId,
  type BookRecord,
} from './books.ts'
export { migrateLegacyBookFiles } from './migrateLegacy.ts'
