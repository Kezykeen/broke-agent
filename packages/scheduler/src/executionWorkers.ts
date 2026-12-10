// Execution queues: trades.execute + ops.topup_float, plus live walletState for decide().
import { eq } from 'drizzle-orm'
import type { Bucket, OrderIntent, Trade, WalletSnapshot } from '@broke-agent/contracts'
import {
  orderIntentFromRow,
  persistOrderIntentState,
  readBookRecord,
  writeBookRecord,
} from '@broke-agent/db'
import { buckets, orderIntents, type SystemDb } from '@broke-agent/db/pg'
import { executeIntent, getWalletSnapshot } from '@broke-agent/executor'
import {
  createDbOnchainSettlement,
  readChainUsdcBalance,
} from '@broke-agent/executor/onchain'
import type { PgBoss } from 'pg-boss'
import { spentAgainstCap, type DecisionsDeps } from './decisionsRun.ts'
import { alreadyDone, withRun } from './runs.ts'

function mergeBucketFromBook(
  relational: Bucket,
  bookBucket: Bucket | null,
): Bucket {
  if (!bookBucket) return relational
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
    if (book?.bucket && typeof book.bucket === 'object') {
      bookBucket = book.bucket as Bucket
    }
    spendPermission = book?.spendPermission ?? null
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

async function mirrorTradeToBook(
  userId: string,
  intent: OrderIntent,
  trade: Trade,
): Promise<void> {
  const book = await readBookRecord(userId)
  if (!book) return
  const priorIntents = Array.isArray(book.intents) ? book.intents : []
  const priorTrades = Array.isArray(book.trades) ? book.trades : []
  await writeBookRecord(userId, {
    ...book,
    intents: [
      ...priorIntents.filter((i) => (i as { key?: string }).key !== intent.key),
      intent,
    ],
    trades: [...priorTrades, trade],
  })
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

  const settle = createDbOnchainSettlement({ db })

  await boss.work<{ intentKey: string }>(
    'trades.execute',
    one(async (data) => {
      const intentKey = data?.intentKey
      if (!intentKey) return

      const [row] = await db
        .select()
        .from(orderIntents)
        .where(eq(orderIntents.key, intentKey))
        .limit(1)
      if (!row) {
        console.warn('[trades.execute] intent missing', intentKey)
        return
      }

      let intent = orderIntentFromRow(row)
      if (intent.route !== 'execute') {
        intent = {
          ...intent,
          state: 'rejected',
          reason: 'suggest route — waiting for approval',
        }
        await persistOrderIntentState(intent)
        return
      }

      const [b] = await db
        .select()
        .from(buckets)
        .where(eq(buckets.id, intent.bucketId))
        .limit(1)
      const userId = b?.userId
      let spendPermission: unknown = null
      if (userId) {
        try {
          const book = await readBookRecord(userId)
          spendPermission = book?.spendPermission ?? null
        } catch {
          /* optional */
        }
      }

      const result = await executeIntent(intent, {
        requireOnchain: true,
        settle: (i) =>
          settle(i, {
            userId: userId ?? '',
            spendPermission,
          }),
      })
      await persistOrderIntentState(result.intent)

      if (result.trade && userId) {
        try {
          await mirrorTradeToBook(userId, result.intent, result.trade)
        } catch (err) {
          console.error('[trades.execute] book mirror failed', err)
        }
      }

      console.log(
        `[trades.execute] ${intentKey} → ${result.intent.state} (${result.settlement})`,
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
