import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

/**
 * Per-wallet durable book — prefs, fills, budget, spend permission payload.
 * `payload` is JSON with bigint encoded as {__bigint:"…"}.
 */
export const books = sqliteTable('books', {
  userId: text('user_id').primaryKey(),
  payload: text('payload').notNull(),
  watchedSymbols: text('watched_symbols').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
})

export type BookRow = typeof books.$inferSelect
