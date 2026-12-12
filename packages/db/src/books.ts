import { eq, sql } from 'drizzle-orm'
import type { Bucket } from '@broke-agent/contracts'
import { syncBucketsToPostgres } from './bucketSync.ts'
import { getPgDb } from './pg/client.ts'
import { walletBooks } from './pg/schema.ts'

export type BookRecord = {
  userId: string
  buckets?: unknown[]
  activeBucketId?: string
  bucket: unknown
  intents: unknown[]
  trades: unknown[]
  receipts: unknown[]
  scores: unknown[]
  budget: unknown
  capSpendOffsetByBucket?: unknown
  capSpendOffset: unknown
  spendByBucket?: unknown
  spendPermission: unknown | null
  watchedSymbols: string[]
  /** Startup tour state (usability plan); free-form, owned by the web app. */
  onboarding?: { tourSeenAt: string | null; checklistHiddenAt?: string | null }
  updatedAt: string
}

export type BookRow = typeof walletBooks.$inferSelect

function stringifyPayload(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    typeof v === 'bigint' ? { __bigint: v.toString() } : v,
  )
}

function parsePayload<T>(raw: string): T {
  return JSON.parse(raw, (_k, v) => {
    if (
      v &&
      typeof v === 'object' &&
      '__bigint' in v &&
      Object.keys(v).length === 1
    ) {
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

let schemaReady = false

/** Idempotent bootstrap for serverless cold starts (also covered by db:migrate). */
export async function ensureDbSchema(): Promise<void> {
  if (schemaReady) return
  const db = getPgDb()
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS wallet_books (
      user_id TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      watched_symbols TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    )
  `)
  schemaReady = true
}

export async function readBookRecord(
  userId: string,
): Promise<BookRecord | null> {
  await ensureDbSchema()
  const id = normalizeUserId(userId)
  const db = getPgDb()
  const rows = await db
    .select()
    .from(walletBooks)
    .where(eq(walletBooks.userId, id))
    .limit(1)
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
  const buckets = Array.isArray(record.buckets)
    ? (record.buckets as Bucket[])
    : record.bucket
      ? [record.bucket as Bucket]
      : []
  const activeBucketId =
    typeof record.activeBucketId === 'string' && record.activeBucketId
      ? record.activeBucketId
      : ((record.bucket as Bucket | null)?.id ?? buckets[0]?.id ?? '')

  const next: BookRecord = {
    userId: id,
    buckets,
    activeBucketId,
    bucket: record.bucket,
    intents: record.intents ?? [],
    trades: record.trades ?? [],
    receipts: record.receipts ?? [],
    scores: record.scores ?? [],
    budget: record.budget,
    capSpendOffsetByBucket: record.capSpendOffsetByBucket ?? {},
    capSpendOffset: record.capSpendOffset ?? 0n,
    spendByBucket: record.spendByBucket ?? {},
    spendPermission: record.spendPermission ?? null,
    watchedSymbols,
    ...(record.onboarding ? { onboarding: record.onboarding } : {}),
    updatedAt: new Date().toISOString(),
  }

  const db = getPgDb()
  await db
    .insert(walletBooks)
    .values({
      userId: id,
      payload: stringifyPayload(next),
      watchedSymbols: JSON.stringify(watchedSymbols),
      updatedAt: next.updatedAt,
    })
    .onConflictDoUpdate({
      target: walletBooks.userId,
      set: {
        payload: stringifyPayload(next),
        watchedSymbols: JSON.stringify(watchedSymbols),
        updatedAt: next.updatedAt,
      },
    })

  // Keep relational buckets in sync so decisions.run sees every open plan.
  try {
    const plans = (buckets.length > 0
      ? buckets
      : next.bucket
        ? [next.bucket as Bucket]
        : []
    ).filter((b) => b && typeof b === 'object' && typeof b.id === 'string')
    if (plans.length > 0) {
      await syncBucketsToPostgres(
        id,
        plans.map((b) => ({ ...b, userId: id })),
      )
    }
  } catch (err) {
    console.error('[db] bucket sync failed', err)
  }

  return next
}
