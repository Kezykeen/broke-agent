// I10: what PeeKay's decision log and stock pages read. Every cluster comes with
// its sources (links), validity, the six factors and their reasons.
import { and, cosineDistance, desc, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import type { ClaimCluster, Gate, NewsReadApi, NewsScore } from '@broke-agent/contracts';
import { claimClusters, clusterItems, newsScores, type SystemDb } from '@broke-agent/db/pg';

type ClusterRow = typeof claimClusters.$inferSelect;

export function toClaimCluster(r: ClusterRow): ClaimCluster {
  return {
    id: r.id, companyId: r.companyId, claim: r.claim, claimType: r.claimType as ClaimCluster['claimType'],
    direction: r.direction as ClaimCluster['direction'], confidence: r.confidence,
    sources: r.sources as ClaimCluster['sources'],
    primaryMatch: r.primaryMatch, marketConfirmation: r.marketConfirmation, relevance: r.relevance,
    factors: r.factors as ClaimCluster['factors'], validity: r.validity,
    firstSeen: r.firstSeen, updatedAt: r.updatedAt, status: r.status as ClaimCluster['status'],
  };
}

export function createNewsReadApi(db: SystemDb): NewsReadApi & {
  latestNewsForStock(companyId: string): Promise<{ score: NewsScore[]; clusters: ClaimCluster[] }>;
} {
  async function forScores(companyId: string, scores: (typeof newsScores.$inferSelect)[]) {
    const score: NewsScore[] = scores.map((s) => ({
      companyId: s.companyId, runId: s.runId, gate: s.gate as Gate, S: s.S, E: s.E, D: s.D, clusterIds: s.clusterIds,
    }));
    if (!scores.length) return { score, clusters: [] };
    // Every cluster that was live for the run, including the ones below the gate, so the
    // log can show "below threshold" as well as what counted.
    const at = scores[0].createdAt;
    const rows = await db.select().from(claimClusters).where(and(
      eq(claimClusters.companyId, companyId),
      lte(claimClusters.firstSeen, at),
      gte(claimClusters.updatedAt, new Date(Date.parse(at) - 48 * 3600_000).toISOString()),
    ));
    const used = new Set(scores.flatMap((s) => s.clusterIds));
    const missing = [...used].filter((id) => !rows.some((r) => r.id === id));
    if (missing.length) rows.push(...await db.select().from(claimClusters).where(inArray(claimClusters.id, missing)));
    const clusters = rows.map(toClaimCluster).sort((a, b) => b.validity - a.validity);
    return { score, clusters };
  }

  return {
    async getCluster(id) {
      const [r] = await db.select().from(claimClusters).where(eq(claimClusters.id, id));
      return r ? toClaimCluster(r) : null;
    },
    async getNewsForStock(companyId, runId) {
      const scores = await db.select().from(newsScores)
        .where(and(eq(newsScores.companyId, companyId), eq(newsScores.runId, runId)));
      return forScores(companyId, scores);
    },
    async latestNewsForStock(companyId) {
      const [last] = await db.select().from(newsScores).where(eq(newsScores.companyId, companyId))
        .orderBy(desc(newsScores.createdAt)).limit(1);
      if (!last) return { score: [], clusters: [] };
      const scores = await db.select().from(newsScores)
        .where(and(eq(newsScores.companyId, companyId), eq(newsScores.runId, last.runId)));
      return forScores(companyId, scores);
    },
  };
}

export interface SimilarClaim { itemId: string; companyId: string; clusterId: string | null; claim: string | null; similarity: number }

/**
 * Past claims closest to an embedding, by cosine similarity (pgvector, HNSW index).
 * For "has this story been told before?" in the decision log, and for tuning CLUSTER_SIMILARITY.
 */
export async function similarClaims(
  db: SystemDb, embedding: number[], opts: { companyId?: string; limit?: number; minSimilarity?: number } = {},
): Promise<SimilarClaim[]> {
  const similarity = sql<number>`1 - (${cosineDistance(clusterItems.embedding, embedding)})`;
  const rows = await db.select({
    itemId: clusterItems.itemId, companyId: clusterItems.companyId, clusterId: clusterItems.clusterId, claim: clusterItems.claim, similarity,
  }).from(clusterItems)
    .where(and(isNotNull(clusterItems.embedding), opts.companyId ? eq(clusterItems.companyId, opts.companyId) : undefined,
      opts.minSimilarity !== undefined ? gte(similarity, opts.minSimilarity) : undefined))
    .orderBy(cosineDistance(clusterItems.embedding, embedding))
    .limit(opts.limit ?? 5);
  return rows.map((r) => ({ ...r, similarity: Number(r.similarity) }));
}
