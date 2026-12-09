// The listening pipeline on an in-process Postgres: feeds in, clusters and news scores out.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@broke-agent/db/pg/testing';
import {
  claimClusters, clusterItems, companies, newsScores, rawItems, sources, tokens, type SystemDb,
} from '@broke-agent/db/pg';
import { analyse } from '../src/analyse.ts';
import { collectNews } from '../src/collect.ts';
import type { ListeningDeps } from '../src/deps.ts';
import { createNewsReadApi, similarClaims } from '../src/read.ts';
import { seedSources } from '../src/sources.ts';
import { article, fakeCheck, fakeCollector, fakeEmbed, fakeInfer } from './fakes.ts';

let db: SystemDb;
let close: () => Promise<void>;
const NOW = new Date('2026-12-08T14:00:00Z');

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  await db.insert(companies).values([
    { id: 'nvda', ticker: 'NVDA', isin: 'US67066G1040', name: 'NVIDIA Corporation', aliases: ['NVDA', 'Nvidia'], cik: 1045810, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' },
    { id: 'aapl', ticker: 'AAPL', isin: 'US0378331005', name: 'Apple Inc.', aliases: ['AAPL'], cik: 320193, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' },
  ]);
  await db.insert(tokens).values({ address: '0xN', companyId: 'nvda', symbol: 'NVDAx', decimals: 18, multiplierWad: 10n ** 18n, updatedAt: '2026-12-01T00:00:00Z' });
  await seedSources(db);
});
afterEach(async () => { await close(); });

const deps = (over: Partial<ListeningDeps> = {}): ListeningDeps & { infer: ReturnType<typeof fakeInfer>; checkCluster: ReturnType<typeof fakeCheck> } => ({
  infer: fakeInfer(), embed: fakeEmbed, checkCluster: fakeCheck(), now: () => NOW, env: {}, ...over,
} as never);

const morningFeed = [
  article({ title: 'Nvidia quarterly revenue beat estimates on data center demand', publishedAt: '2026-12-08T11:30:00Z' }),
  article({ title: 'Nvidia results: revenue rose to a record as estimates were beaten', url: 'https://www.cnbc.com/nvda-results', publisher: 'CNBC', publishedAt: '2026-12-08T11:40:00Z' }),
  article({ title: 'NVIDIA Corporation 8-K: Item 2.02 Results of operations and financial condition', url: 'https://www.sec.gov/Archives/edgar/data/1045810/x/nvda-8k.htm', publisher: 'SEC EDGAR', text: 'NVIDIA announced financial results for the third quarter: record revenue of $35.1 billion.', publishedAt: '2026-12-08T12:00:00Z' }),
  article({ title: 'Rumour: new export limits could hit NVDAx holders', url: 'https://hot-takes.example/nvda-export', publisher: 'Hot Takes', publishedAt: '2026-12-08T12:30:00Z' }),
  article({ title: 'Ten holiday recipes with apple and cinnamon', url: 'https://food.example/recipes', publisher: 'Food' }),
  // the first story again, through a tracking link
  article({ title: 'Nvidia quarterly revenue beat estimates on data center demand', url: 'https://reuters.com/Nvidia%20quarterly%20revenue%20beat%20estimates%20on%20data%20center%20demand?utm_source=tw', externalId: 'dup', publishedAt: '2026-12-08T11:30:00Z' }),
];

describe('news.collect', () => {
  it('stores each story once, drops items naming no tracked company, and flags a trusted filing', async () => {
    const col = fakeCollector('finnhub', [morningFeed]);
    const stats = await collectNews(db, deps(), { runId: 'c1', collectors: [col] });
    expect(stats).toMatchObject({ fetched: 6, stored: 4, duplicates: 1, offTopic: 1 });
    const rows = await db.select().from(rawItems);
    expect(rows.map((r) => r.sourceId).sort()).toEqual(['cnbc.com', 'hot-takes.example', 'reuters.com', 'sec.gov']);
    expect(rows.every((r) => r.companyIds.includes('nvda'))).toBe(true);
    // the unknown blog is added as a new tier-4 source
    const [blog] = await db.select().from(sources).where(eq(sources.id, 'hot-takes.example'));
    expect(blog).toMatchObject({ tier: 4, seeded: false });
    // 3 origins inside an hour do not apply (items are hours old), but the filing and Reuters are within 2 hours
    expect(stats.triggers.map((t) => [t.companyId, t.reason])).toEqual([['nvda', 'trusted_source']]);
  });

  it('keeps each collector cursor and skips collectors without keys', async () => {
    const col = fakeCollector('finnhub', [morningFeed, []]);
    await collectNews(db, deps(), { runId: 'c1', collectors: [col] });
    const again = await collectNews(db, deps(), { runId: 'c2', collectors: [col, { ...fakeCollector('neynar', []), requires: ['NEYNAR_API_KEY'] }] });
    expect(col.cursors).toEqual([null, 'c1']);
    expect(again.skippedCollectors).toEqual(['neynar']);
  });
});

describe('listening.analyse', () => {
  it('clusters one event across outlets, scores validity and writes a news score per gate', async () => {
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [morningFeed])] });
    const d = deps();
    const stats = await analyse(db, d, 'nvda', 'run1');
    expect(stats).toMatchObject({ pending: 4, clustered: 4, notNews: 0, failed: 0, clustersScored: 2 });

    const clusters = await db.select().from(claimClusters);
    expect(clusters).toHaveLength(2);
    const beat = clusters.find((c) => c.claimType === 'earnings')!;
    const rumour = clusters.find((c) => c.claimType === 'legal_regulatory')!;
    expect((beat.sources as unknown[]).length).toBe(3);
    expect(beat.validity).toBeGreaterThanOrEqual(85);
    expect(beat.status).toBe('published');
    expect((beat.factors as { key: string; reason: string }[]).map((f) => f.key)).toHaveLength(6);
    expect(beat.claim).toMatch(/8-K|revenue/);                       // the claim comes from the best source
    expect(rumour.validity).toBeLessThan(65);                          // one unknown blog
    expect(rumour.direction).toBe(-1);

    const scores = await db.select().from(newsScores).where(eq(newsScores.runId, 'run1'));
    expect(scores.map((s) => s.gate).sort()).toEqual([65, 75, 85]);
    const at75 = scores.find((s) => s.gate === 75)!;
    expect(at75.clusterIds).toEqual([beat.id]);
    expect(at75.S).toBe(1);
    expect(at75.D).toBe(0);
    expect(at75.E).toBeGreaterThan(0.3);
  });

  it('is idempotent: re-running writes no duplicate items, clusters or scores', async () => {
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [morningFeed])] });
    const d = deps();
    await analyse(db, d, 'nvda', 'run1');
    const callsAfterFirst = d.infer.calls.length;
    const again = await analyse(db, d, 'nvda', 'run1');
    expect(again.pending).toBe(0);
    expect(d.infer.calls.length).toBe(callsAfterFirst);
    expect(await db.select().from(claimClusters)).toHaveLength(2);
    expect(await db.select().from(clusterItems)).toHaveLength(4);
    expect(await db.select().from(newsScores)).toHaveLength(3);
  });

  it('a later item joins its cluster and keeps the cluster id stable', async () => {
    const col = fakeCollector('finnhub', [morningFeed.slice(0, 1), [article({ title: 'Nvidia beat revenue estimates, CNBC confirms', url: 'https://www.marketwatch.com/n', publisher: 'MarketWatch', publishedAt: '2026-12-08T13:30:00Z' })]]);
    await collectNews(db, deps(), { runId: 'c1', collectors: [col] });
    await analyse(db, deps(), 'nvda', 'run1');
    const [first] = await db.select().from(claimClusters);
    await collectNews(db, deps(), { runId: 'c2', collectors: [col] });
    await analyse(db, deps(), 'nvda', 'run2');
    const after = await db.select().from(claimClusters);
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(first.id);
    expect((after[0].sources as unknown[]).length).toBe(2);
  });

  it('a primary source denying a rumour caps the rumour and gives its source a miss', async () => {
    const feed = [
      article({ title: 'Rumour: new export limits could hit Nvidia, people familiar say', url: 'https://www.bloomberg.com/x', publisher: 'Bloomberg', publishedAt: '2026-12-08T09:00:00Z' }),
      article({ title: 'Nvidia denies report of new export limits', url: 'https://www.businesswire.com/nvda-statement', publisher: 'Business Wire', publishedAt: '2026-12-08T12:00:00Z' }),
    ];
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [feed])] });
    await analyse(db, deps({ checkCluster: fakeCheck({ primaryMatch: 0 }) }), 'nvda', 'run1');
    const clusters = await db.select().from(claimClusters);
    const rumour = clusters.find((c) => c.direction === -1)!;
    const denial = clusters.find((c) => c.direction === 1)!;
    expect(rumour.validity).toBeLessThanOrEqual(30);
    expect(JSON.stringify(rumour.factors)).toMatch(/Hard rule: contradicted/);
    expect(denial.primaryMatch).toBe(0);
    expect(denial.validity).toBeGreaterThan(rumour.validity);
    const [bbg] = await db.select().from(sources).where(eq(sources.id, 'bloomberg.com'));
    expect(bbg.misses).toBe(1);
    // a second run does not count the miss again
    await analyse(db, deps({ checkCluster: fakeCheck({ primaryMatch: 0 }) }), 'nvda', 'run2');
    const [bbg2] = await db.select().from(sources).where(eq(sources.id, 'bloomberg.com'));
    expect(bbg2.misses).toBe(1);
  });

  it('stops cleanly when the LLM budget is spent and leaves items for the next run', async () => {
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [morningFeed])] });
    const broke = Object.assign(async () => { throw Object.assign(new Error('budget'), { error: { kind: 'budget_exceeded' } }); }, { calls: [] });
    const stats = await analyse(db, deps({ infer: broke as never }), 'nvda', 'run1');
    expect(stats.budgetStopped).toBe(true);
    expect(await db.select().from(clusterItems)).toHaveLength(0);
    expect(await db.select().from(newsScores)).toHaveLength(3);         // E = 0: "no news" is still written
  });

  it('the read API returns the run\'s scores and every live cluster with its factors', async () => {
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [morningFeed])] });
    await analyse(db, deps(), 'nvda', 'run1');
    const api = createNewsReadApi(db);
    const news = await api.getNewsForStock('nvda', 'run1');
    expect(news.score).toHaveLength(3);
    expect(news.clusters).toHaveLength(2);                              // below-gate clusters are included for the log
    expect(news.clusters[0].factors.every((f) => f.reason)).toBe(true);
    expect(await api.getCluster(news.clusters[0].id)).toMatchObject({ id: news.clusters[0].id, companyId: 'nvda' });
    expect(await api.getCluster('nope')).toBeNull();
  });

  it('stores embeddings in pgvector and finds similar past claims by cosine', async () => {
    await collectNews(db, deps(), { runId: 'c1', collectors: [fakeCollector('finnhub', [morningFeed])] });
    await analyse(db, deps(), 'nvda', 'run1');
    const [query] = await fakeEmbed(['revenue beat']);
    const near = await similarClaims(db, query, { companyId: 'nvda', minSimilarity: 0.9 });
    expect(near).toHaveLength(3);                                       // Reuters, CNBC and the 8-K
    expect(near.every((n) => n.similarity > 0.99)).toBe(true);
    expect(new Set(near.map((n) => n.clusterId)).size).toBe(1);
    const all = await similarClaims(db, query, { limit: 10 });
    expect(all.at(-1)!.similarity).toBeLessThan(0.1);                  // the export rumour is far away
  });
});
