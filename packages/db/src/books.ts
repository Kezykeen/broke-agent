import { eq } from 'drizzle-orm'
import { ensureDbSchema, getDb } from './client.ts'
import { books } from './schema.ts'

export type BookRecord = {
  userId: string
  bucket: unknown
  intents: unknown[]
  trades: unknown[]
  receipts: unknown[]
  scores: unknown[]
  budget: unknown
  capSpendOffset: unknown
  spendPermission: unknown | null
  watchedSymbols: string[]
  updatedAt: string
}

function stringifyPayload(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    typeof v === 'bigint' ? { __bigint: v.toString() } : v,
  )
}

function parsePayload<T>(raw: string): T {
  return JSON.parse(raw, (_k, v) => {
    if (v && typeof v === 'object' && '__bigint' in v && Object.keys(v).length === 1) {
      return BigInt((v as { __bigint: string }).__bigint)
    }
    return v
  }) as T
}

export function normalizeUserId(userId: string): string {
  const id = userId.trim().toLowerCase()
  if (!id) throw new Error('userId required')
  if (id === 'anon') return 'anon'
  if (!/^0x[a-f0-9]{40}$/.test(id)) {
    throw new Error('userId must be anon or a 0x wallet address')
  }
  return id
}

export async function readBookRecord(
  userId: string,
): Promise<BookRecord | null> {
  await ensureDbSchema()
  const id = normalizeUserId(userId)
  const db = getDb()
  const rows = await db.select().from(books).where(eq(books.userId, id)).limit(1)
  const row = rows[0]
  if (!row) return null
  const record = parsePayload<BookRecord>(row.payload)
  return {
    ...record,
    userId: id,
    watchedSymbols: Array.isArray(record.watchedSymbols)
      ? record.watchedSymbols
      : parsePayload<string[]>(row.watchedSymbols || '[]'),
    updatedAt: row.updatedAt,
  }
}

export async function writeBookRecord(
  userId: string,
  record: Omit<BookRecord, 'userId' | 'updatedAt'> & {
    userId?: string
    updatedAt?: string
  },
): Promise<BookRecord> {
  await ensureDbSchema()
  const id = normalizeUserId(userId)
  const watchedSymbols = Array.isArray(record.watchedSymbols)
    ? record.watchedSymbols
    : []
  const next: BookRecord = {
    userId: id,
    bucket: record.bucket,
    intents: record.intents ?? [],
    trades: record.trades ?? [],
    receipts: record.receipts ?? [],
    scores: record.scores ?? [],
    budget: record.budget,
    capSpendOffset: record.capSpendOffset ?? 0n,
    spendPermission: record.spendPermission ?? null,
    watchedSymbols,
    updatedAt: new Date().toISOString(),
  }

  const db = getDb()
  await db
    .insert(books)
    .values({
      userId: id,
      payload: stringifyPayload(next),
      watchedSymbols: JSON.stringify(watchedSymbols),
      updatedAt: next.updatedAt,
    })
    .onConflictDoUpdate({
      target: books.userId,
      set: {
        payload: stringifyPayload(next),
        watchedSymbols: JSON.stringify(watchedSymbols),
        updatedAt: next.updatedAt,
      },
    })

  return next
}
