// Execution queues: trades.execute + ops.topup_float, plus live walletState for decide().
import { eq } from 'drizzle-orm'
import type { Bucket, WalletSnapshot } from '@broke-agent/contracts'
import { readBookRecord } from '@broke-agent/db'
import { buckets, orderIntents, type SystemDb } from '@broke-agent/db/pg'
import { getWalletSnapshot } from '@broke-agent/executor'
import {
  readChainUsdcBalance,
  runTrade,
  spendPermissionFor,
} from '@broke-agent/executor/onchain'
import type { PgBoss } from 'pg-boss'
import { spentAgainstCap, type DecisionsDeps } from './decisionsRun.ts'
import { alreadyDone, withRun } from './runs.ts'

/**
 * The book's copy of this plan: from `buckets[]`, else `bucket` (the plan open in
 * the app) only when it is the same plan. Never another plan's limit or status.
 */
export function bookPlanFor(book: { bucket?: unknown; buckets?: unknown } | null, bucketId: string): Bucket | null {
  if (!book) return null
  const list = Array.isArray(book.buckets) ? (book.buckets as Bucket[]) : []
  const found = list.find((b) => b && b.id === bucketId)
  if (found) return found
  const open = book.bucket as Bucket | undefined
  return open && typeof open === 'object' && open.id === bucketId ? open : null
}

export function mergeBucketFromBook(
  relational: Bucket,
  bookBucket: Bucket | null,
): Bucket {
  if (!bookBucket || bookBucket.id !== relational.id) return relational
  return {
    ...relational,
    status: bookBucket.status,
    permission: bookBucket.permission,
    usdcTotal: bookBucket.usdcTotal,
    automation: bookBucket.automation,
    risk: bookBucket.risk,
    allocations: bookBucket.allocations.length
      ? bookBucket.allocations
      : relational.allocations,
  }
}

/**
 * Live walletState: chain USDC + book permission + spend from confirmed intents.
 */
export const liveWalletState: DecisionsDeps['walletState'] = async (
  bucket,
  { db, asOf },
): Promise<WalletSnapshot> => {
  const spent = await spentAgainstCap(db, bucket.id)
  let bookBucket: Bucket | null = null
  let spendPermission: unknown = null
  try {
    const book = await readBookRecord(bucket.userId)
    bookBucket = bookPlanFor(book, bucket.id)
    spendPermission = book ? spendPermissionFor(book, bucket.id) : null
  } catch {
    /* book optional */
  }
  const merged = mergeBucketFromBook(bucket, bookBucket)

  let usdcBalance = merged.usdcTotal
  try {
    usdcBalance = await readChainUsdcBalance(bucket.userId as `0x${string}`)
  } catch {
    /* fall back to book total */
  }

  // Prefer on-chain remaining from spend permission when present.
  let spentOverride = spent
  let authorizedOverride: boolean | undefined
  if (
    spendPermission &&
    typeof spendPermission === 'object' &&
    'permission' in (spendPermission as object)
  ) {
    try {
      const { getPermissionStatus } = await import(
        '@base-org/account/spend-permission'
      )
      const status = await getPermissionStatus(
        spendPermission as Parameters<typeof getPermissionStatus>[0],
      )
      if (status && typeof status.remainingSpend === 'bigint') {
        const cap = merged.permission.usdcCap
        spentOverride = cap > status.remainingSpend ? cap - status.remainingSpend : 0n
        authorizedOverride =
          merged.status === 'active' &&
          status.isActive &&
          status.remainingSpend > 0n
      }
    } catch {
      /* permission status optional */
    }
  }

  const snap = getWalletSnapshot({
    bucket: merged,
    usdcBalance,
    spentAgainstCap: spentOverride,
    now: asOf,
  })
  if (authorizedOverride !== undefined) {
    return { ...snap, authorized: authorizedOverride }
  }
  return snap
}

export async function registerExecutionWorkers(
  boss: PgBoss,
  db: SystemDb,
): Promise<void> {
  const one =
    <T>(fn: (data: T) => Promise<unknown>) =>
    async (jobs: { data: T }[]) => {
      for (const j of jobs) await fn(j.data)
    }

  // Same path as the app's Approve button (executor/src/runTrade.ts): claims the
  // intent, settles on Base, saves the fill to order_intents and the wallet book,
  // and logs every step to trade_events. Suggestions are never executed here.
  await boss.work<{ intentKey: string }>(
    'trades.execute',
    one(async (data) => {
      const intentKey = data?.intentKey
      if (!intentKey) return

      const [row] = await db
        .select({ bucketId: orderIntents.bucketId })
        .from(orderIntents)
        .where(eq(orderIntents.key, intentKey))
        .limit(1)
      if (!row) {
        console.warn('[trades.execute] intent missing', intentKey)
        return
      }
      const [b] = await db
        .select({ userId: buckets.userId })
        .from(buckets)
        .where(eq(buckets.id, row.bucketId))
        .limit(1)
      if (!b) {
        console.warn('[trades.execute] plan missing', row.bucketId)
        return
      }

      const r = await runTrade(db, { userId: b.userId, intentKey, approve: false, source: 'worker' })
      console.log(
        r.ok
          ? `[trades.execute] ${intentKey} -> ${r.intent.state} (${r.settlement})${r.failure ? ` ${r.failure.code}` : ''}`
          : `[trades.execute] ${intentKey} skipped: ${r.body.code} ${r.body.error}`,
      )
    }),
  )

  await boss.work(
    'ops.topup_float',
    one(async () => {
      const now = new Date()
      const key = `topup:${now.toISOString().slice(0, 10)}:${now.getUTCHours()}`
      if (await alreadyDone(db, 'ops.topup_float', key)) return
      await withRun(
        db,
        'ops.topup_float',
        key,
        async () => {
          const { reportFloatStatus, maybeTopUpFloat } = await import(
            '@broke-agent/executor/onchain'
          )
          const status = await reportFloatStatus()
          const topped = await maybeTopUpFloat(status)
          return { ...status, ...topped }
        },
        now,
      )
    }),
  )
}
