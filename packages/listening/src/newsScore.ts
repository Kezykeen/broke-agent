// F11: the news score per stock and gate (System Map, Detail B).
//   W = min(0.60, confidence x relevance x validity/100 x recency), rounded to 2 places
//   E = sum of W over clusters at or above the gate          (evidence)
//   S = sum of W x direction / E                             (-1..+1; hold claims pull toward 0)
//   D = 1 - |P - N| / (P + N), P and N the W of buy and sell claims (disagreement, 0 when one-sided)
import type { Gate, NewsScore } from '@broke-agent/contracts';

export const MAX_CLUSTER_WEIGHT = 0.6;
/** Recency halves every 24 hours since the cluster's newest item. */
export const RECENCY_HALF_LIFE_HOURS = 24;

export interface ScoredCluster {
  id: string; direction: 1 | -1 | 0; confidence: number; relevance: number; validity: number;
  recency: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function recency(lastItemAt: string, asOf: Date): number {
  const hours = Math.max(0, (asOf.getTime() - Date.parse(lastItemAt)) / 3600_000);
  return Math.pow(0.5, hours / RECENCY_HALF_LIFE_HOURS);
}

export function clusterWeight(c: Pick<ScoredCluster, 'confidence' | 'relevance' | 'validity' | 'recency'>): number {
  return round2(Math.min(MAX_CLUSTER_WEIGHT, c.confidence * c.relevance * (c.validity / 100) * c.recency));
}

export function newsScore(companyId: string, runId: string, gate: Gate, clusters: ScoredCluster[]): NewsScore & { weights: Record<string, number> } {
  const used = clusters.filter((c) => c.validity >= gate).map((c) => ({ c, w: clusterWeight(c) })).filter((x) => x.w > 0);
  const E = used.reduce((s, x) => s + x.w, 0);
  const net = used.reduce((s, x) => s + x.w * x.c.direction, 0);
  const P = used.filter((x) => x.c.direction === 1).reduce((s, x) => s + x.w, 0);
  const N = used.filter((x) => x.c.direction === -1).reduce((s, x) => s + x.w, 0);
  return {
    companyId, runId, gate,
    S: E > 0 ? net / E : 0,
    E: Math.round(E * 1e6) / 1e6,                  // weights are 2-place values; drop float noise
    D: P + N > 0 ? 1 - Math.abs(P - N) / (P + N) : 0,
    clusterIds: used.map((x) => x.c.id),
    weights: Object.fromEntries(used.map((x) => [x.c.id, x.w])),
  };
}
