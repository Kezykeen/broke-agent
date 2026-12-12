// Decisions page (usability plan): every decision for the user's plans, newest
// first, with the data the system already stores. Holds are included, since
// "why didn't it buy?" is the question users ask most.
//
//   GET /api/scores/decisions?userId=0x…&limit=60   (wallet-signed)
import { desc, eq, inArray } from 'drizzle-orm'
import {
  buckets,
  claimClusters,
  getPgDb,
  orderIntents,
  stockScores,
} from '@broke-agent/db/pg'
import type { ClaimCluster, TraceStep } from '@broke-agent/contracts'
import type { DecisionRow } from './types.ts'

export type { DecisionNews, DecisionRow } from './types.ts'

const MAX_LIMIT = 200

export async function listDecisions(userId: string, limit = 60): Promise<DecisionRow[]> {
  const db = getPgDb()
  const plans = await db
    .select({ id: buckets.id, name: buckets.name })
    .from(buckets)
    .where(eq(buckets.userId, userId))
  if (!plans.length) return []
  const planName = new Map(plans.map((p) => [p.id, p.name]))

  const scores = await db
    .select()
    .from(stockScores)
    .where(inArray(stockScores.bucketId, plans.map((p) => p.id)))
    .orderBy(desc(stockScores.asOf))
    .limit(Math.min(Math.max(limit, 1), MAX_LIMIT))
  if (!scores.length) return []

  const [intents, clusters] = await Promise.all([
    db
      .select()
      .from(orderIntents)
      .where(inArray(orderIntents.stockScoreId, scores.map((s) => s.id))),
    (() => {
      const ids = [...new Set(scores.flatMap((s) => s.clusterIds ?? []))]
      return ids.length
        ? db.select().from(claimClusters).where(inArray(claimClusters.id, ids))
        : Promise.resolve([])
    })(),
  ])
  const intentByScore = new Map(intents.map((i) => [i.stockScoreId, i]))
  const clusterById = new Map(clusters.map((c) => [c.id, c]))

  return scores.map((s) => {
    const i = intentByScore.get(s.id)
    const news = (s.clusterIds ?? [])
      .map((id) => clusterById.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        claim: c.claim,
        direction: c.direction,
        validity: c.validity,
        sources: ((c.sources ?? []) as ClaimCluster['sources']).map((src) => ({
          publisher: src.publisher,
          url: src.url,
          tier: src.tier,
          publishedAt: src.publishedAt,
        })),
      }))
    return {
      id: s.id,
      companyId: s.companyId,
      bucketId: s.bucketId ?? '',
      planName: planName.get(s.bucketId ?? '') ?? 'Plan',
      asOf: new Date(s.asOf).toISOString(),
      action: s.action,
      gate: s.gate,
      S: s.S,
      E: s.E,
      D: s.D,
      R: s.R,
      F: s.F,
      trace: (s.trace ?? []) as TraceStep[],
      intent: i
        ? {
            key: i.key,
            state: i.state,
            route: i.route,
            usdcAmount: i.usdcAmount == null ? null : String(i.usdcAmount),
            reason: i.reason ?? null,
            trace: i.trace ?? [],
          }
        : null,
      news,
    }
  })
}
