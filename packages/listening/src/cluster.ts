// F9: online clustering. A new claim joins the most similar open cluster for the
// same company, with a compatible claim type and the same direction, whose first
// item is within 48 hours (System Map rule); otherwise it opens a new cluster.
// Opposite claims ("Q3 beat" and "Q3 missed") are always separate clusters.
// Cluster ids are derived from their first item, so they are stable across runs.
import { createHash } from 'node:crypto';
import type { ClaimType } from '@broke-agent/contracts';

export const CLUSTERING = {
  /** Cosine similarity to join. 0.85 is the starting value for voyage-4-lite; tune on the eval day. */
  similarity: Number(process.env.CLUSTER_SIMILARITY) || 0.85,
  windowHours: 48,
  closeAfterIdleHours: 48,
} as const;

export interface OpenCluster {
  clusterId: string; claimType: string; direction: number;
  centroid: number[]; n: number; firstSeen: string; lastItemAt: string;
}

export interface ClaimToPlace { claimType: ClaimType; direction: 1 | -1 | 0; embedding: number[]; publishedAt: string }

export const clusterIdFor = (companyId: string, itemId: string) =>
  `cl_${createHash('sha256').update(`${companyId}\u0000${itemId}`).digest('hex').slice(0, 20)}`;

export function compatibleTypes(a: string, b: string): boolean {
  return a === b || a === 'other' || b === 'other';
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}

/** The cluster a claim joins, or null for a new one. Pure. */
export function chooseCluster(
  claim: ClaimToPlace, open: OpenCluster[], threshold: number = CLUSTERING.similarity,
): { clusterId: string; similarity: number } | null {
  const at = Date.parse(claim.publishedAt);
  let best: { clusterId: string; similarity: number } | null = null;
  for (const c of open) {
    if (c.direction !== claim.direction || !compatibleTypes(c.claimType, claim.claimType)) continue;
    const age = at - Date.parse(c.firstSeen);
    if (age > CLUSTERING.windowHours * 3600_000 || age < -CLUSTERING.windowHours * 3600_000) continue;
    const similarity = cosineSimilarity(claim.embedding, c.centroid);
    if (similarity >= threshold && (!best || similarity > best.similarity)) best = { clusterId: c.clusterId, similarity };
  }
  return best;
}

/** Running mean of the members' vectors. */
export function addToCentroid(centroid: number[], n: number, v: number[]): number[] {
  return centroid.map((x, i) => (x * n + (v[i] ?? 0)) / (n + 1));
}
