import { and, desc, eq, ne } from 'drizzle-orm'
import type { Bucket, OrderIntent, StockScore } from '@broke-agent/contracts'
import { getPgDb } from './pg/client.ts'
import {
  bucketAllocations,
  buckets,
  orderIntents,
  stockScores,
} from './pg/schema.ts'

type IntentRow = typeof orderIntents.$inferSelect

function asBigint(v: bigint | string | null | undefined): bigint | undefined {
  if (v == null) return undefined
  return typeof v === 'bigint' ? v : BigInt(v)
}

/** Map an order_intents row to the shared OrderIntent contract. */
export function orderIntentFromRow(r: IntentRow): OrderIntent {
  return {
    key: r.key,
    bucketId: r.bucketId,
    companyId: r.companyId,
    action: r.action,
    usdcAmount: asBigint(r.usdcAmount),
    tokenAmount: asBigint(r.tokenAmount),
    route: r.route,
    stockScoreId: r.stockScoreId,
    inputs: r.inputs,
    inputsHash: r.inputsHash,
    trace: r.trace,
    reason: r.reason ?? undefined,
    state: r.state as OrderIntent['state'],
    engineVersion: r.engineVersion,
  }
}

function permissionJson(permission: Bucket['permission']) {
  return {
    usdcCap: permission.usdcCap.toString(),
    periodDays: permission.periodDays,
    expires: permission.expires,
    hash: permission.hash,
    tokenPermissions: permission.tokenPermissions,
  }
}

/**
 * Upsert the UI bucket into relational tables so decisions.run can see it.
 * Closes any other non-closed buckets for the same wallet.
 */
export async function syncBucketToPostgres(bucket: Bucket): Promise<void> {
  const db = getPgDb()
  const userId = bucket.userId.trim().toLowerCase()

  await db
    .update(buckets)
    .set({ status: 'closed' })
    .where(
      and(
        eq(buckets.userId, userId),
        ne(buckets.id, bucket.id),
        ne(buckets.status, 'closed'),
      ),
    )

  await db
    .insert(buckets)
    .values({
      id: bucket.id,
      userId,
      name: bucket.name,
      usdcTotal: bucket.usdcTotal,
      risk: bucket.risk,
      automation: bucket.automation,
      permission: permissionJson(bucket.permission),
      status: bucket.status,
    })
    .onConflictDoUpdate({
      target: buckets.id,
      set: {
        name: bucket.name,
        usdcTotal: bucket.usdcTotal,
        risk: bucket.risk,
        automation: bucket.automation,
        permission: permissionJson(bucket.permission),
        status: bucket.status,
      },
    })

  await db
    .delete(bucketAllocations)
    .where(eq(bucketAllocations.bucketId, bucket.id))

  if (bucket.allocations.length > 0) {
    await db.insert(bucketAllocations).values(
      bucket.allocations.map((a) => ({
        bucketId: bucket.id,
        companyId: a.companyId.toLowerCase(),
        pct: a.pct,
        cashLeft: a.cashLeft,
        tokenHeld: a.tokenHeld,
      })),
    )
  }
}

/** Latest decision scores for a bucket (one row per company, most recent asOf). */
export async function latestStockScoresForBucket(
  bucketId: string,
): Promise<StockScore[]> {
  const db = getPgDb()
  const rows = await db
    .select()
    .from(stockScores)
    .where(eq(stockScores.bucketId, bucketId))
    .orderBy(desc(stockScores.asOf))
    .limit(64)

  const seen = new Set<string>()
  const out: StockScore[] = []
  for (const r of rows) {
    if (seen.has(r.companyId)) continue
    seen.add(r.companyId)
    out.push({
      id: r.id,
      companyId: r.companyId,
      runId: r.runId,
      gate: r.gate as StockScore['gate'],
      bucketId: r.bucketId ?? undefined,
      S: r.S,
      E: r.E,
      D: r.D,
      R: r.R,
      F: r.F,
      clusterIds: r.clusterIds,
    })
  }
  return out
}

/** Latest order intents for a bucket (Approvals / Trades sync). */
export async function latestOrderIntentsForBucket(
  bucketId: string,
): Promise<OrderIntent[]> {
  const db = getPgDb()
  const rows = await db
    .select()
    .from(orderIntents)
    .where(eq(orderIntents.bucketId, bucketId))
    .orderBy(desc(orderIntents.updatedAt))
    .limit(100)
  return rows.map(orderIntentFromRow)
}

/** Load one intent by key, or null. */
export async function getOrderIntentByKey(
  key: string,
): Promise<OrderIntent | null> {
  const db = getPgDb()
  const [row] = await db
    .select()
    .from(orderIntents)
    .where(eq(orderIntents.key, key))
    .limit(1)
  return row ? orderIntentFromRow(row) : null
}

/** Persist intent state after approve / settle. */
export async function persistOrderIntentState(
  intent: OrderIntent,
): Promise<void> {
  const db = getPgDb()
  await db
    .update(orderIntents)
    .set({
      state: intent.state,
      route: intent.route,
      reason: intent.reason ?? null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(orderIntents.key, intent.key))
}
