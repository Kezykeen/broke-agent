// F9: online clustering in pgvector. Same company, compatible claim type, last item within 48 h.
export const CLUSTERING = { similarity: 0.85, windowHours: 48, closeAfterIdleHours: 48 } as const;

export async function assignCluster(_item: { companyId: string; claimType: string; embedding: number[] }): Promise<string> {
  // TODO: nearest open cluster above CLUSTERING.similarity, else open a new one. Keep IDs stable.
  throw new Error('clustering not implemented yet');
}
