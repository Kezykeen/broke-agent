// Fake I6 output so Precious and PeeKay can build against it before the real pipeline runs.
import type { ClaimCluster, NewsScore } from '../src/index.ts';

const companies = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL'];
const now = '2026-12-06T11:00:00Z';

export const fakeClusters: ClaimCluster[] = Array.from({ length: 10 }, (_, i) => {
  const companyId = companies[i % companies.length];
  const validity = 55 + i * 4;
  return {
    id: `fake-cluster-${i + 1}`,
    companyId,
    claim: `${companyId} fake claim ${i + 1}`,
    claimType: i % 2 === 0 ? 'earnings' : 'product',
    direction: i % 3 === 0 ? -1 : 1,
    confidence: 0.6 + (i % 4) * 0.1,
    sources: [{ publisher: 'Reuters', url: `https://example.com/${i + 1}`, tier: 1, publishedAt: now, originGroupId: `og-${i + 1}` }],
    primaryMatch: 0.5, marketConfirmation: 0.5, relevance: 0.5,
    factors: [
      { key: 'source_reputation', score: 0.9, weight: 0.25, reason: 'Tier 1 outlet' },
      { key: 'corroboration', score: 0.4, weight: 0.2, reason: 'One origin' },
      { key: 'primary_source', score: 0.5, weight: 0.2, reason: 'Fake research check' },
      { key: 'market_confirmation', score: 0.5, weight: 0.15, reason: 'Fake research check' },
      { key: 'content_quality', score: 0.8, weight: 0.1, reason: 'Specific numbers, quoted' },
      { key: 'freshness', score: 1, weight: 0.1, reason: 'Under 1 hour old' },
    ],
    validity,
    firstSeen: now, updatedAt: now, status: 'published',
  } satisfies ClaimCluster;
});

export const fakeNewsScores: NewsScore[] = companies.flatMap((companyId) =>
  ([65, 75, 85] as const).map((gate) => {
    const ids = fakeClusters.filter((c) => c.companyId === companyId && c.validity >= gate).map((c) => c.id);
    return { companyId, runId: 'fake-run', gate, S: ids.length ? 0.3 : 0, E: ids.length / 2, D: 0.1, clusterIds: ids };
  }),
);
