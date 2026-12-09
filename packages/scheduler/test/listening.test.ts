// news.collect -> listening.analyse -> decisions.run on one in-process Postgres:
// articles in, a news score Precious's decide() reads, an order intent out.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@broke-agent/db/pg/testing';
import {
  bucketAllocations, buckets, claimClusters, companies, newsScores, orderIntents, researchSignals, stockScores, tokenMarks, tokens, type SystemDb,
} from '@broke-agent/db/pg';
import { analyse, collectNews, seedSources, type ListeningDeps } from '@broke-agent/listening';
import { SIGNAL_VERSION } from '@broke-agent/research';
import type { WalletSnapshot } from '@broke-agent/contracts';
import { runDecisions } from '../src/decisionsRun.ts';
import { article, fakeCheck, fakeCollector, fakeEmbed, fakeInfer } from '../../listening/test/fakes.ts';

let db: SystemDb;
let close: () => Promise<void>;
const usdc = (d: number) => BigInt(Math.round(d * 1e6));
const NEWS_AT = new Date('2026-12-08T14:00:00Z');
const ASOF = new Date('2026-12-08T15:00:00Z');
const metricsRow = { ma50: 180, ma200: 160, ret12m: 0.35, vol30: 0.45, vol90: 0.5, drawdown: 0.08, beta: 1.7 };
const walletState = async (b: { id: string }): Promise<WalletSnapshot> =>
  ({ bucketId: b.id, usdcBalance: usdc(100), allowanceLeft: usdc(100), authorized: true, at: ASOF.toISOString() });

const deps = (): ListeningDeps => ({ infer: fakeInfer(), embed: fakeEmbed, checkCluster: fakeCheck(), now: () => NEWS_AT, env: {} });

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  await db.insert(companies).values({ id: 'nvda', ticker: 'NVDA', isin: 'US67066G1040', name: 'NVIDIA Corporation', aliases: ['NVDA', 'Nvidia'], cik: 1045810, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' });
  await db.insert(tokens).values({ address: '0xN', companyId: 'nvda', symbol: 'NVDAx', decimals: 18, multiplierWad: 10n ** 18n, navFeedAddress: '0xF', updatedAt: '2026-12-01T00:00:00Z' });
  await db.insert(tokenMarks).values({ token: '0xN', slot: '2026-12-08T14:45:00Z', companyId: 'nvda', dex: usdc(190.4), nav: usdc(190), gap: 0.0021,
    stale: false, paused: false, referenceSource: 'nav', multiplierWad: 10n ** 18n, readAt: '2026-12-08T14:45:00Z' });
  await db.insert(researchSignals).values({ companyId: 'nvda', date: '2026-12-07', signalVersion: SIGNAL_VERSION, R: 0.2, components: {}, metrics: metricsRow, eventSensitivity: [] });
  await db.insert(buckets).values({ id: 'b1', userId: 'u', name: 'Big Tech', usdcTotal: usdc(100), risk: 'balanced', automation: 'autopilot', status: 'active',
    permission: { usdcCap: '100000000', periodDays: 30, expires: '2027-01-07T00:00:00Z', hash: 'h', tokenPermissions: ['trade:nvda'] } });
  await db.insert(bucketAllocations).values({ bucketId: 'b1', companyId: 'nvda', pct: 100, cashLeft: usdc(100), tokenHeld: 0n });
  await seedSources(db);
});
afterEach(async () => { await close(); });

describe('listening feeds decisions', () => {
  it('a corroborated earnings beat becomes a news score that decide() buys on, citing the cluster', async () => {
    const feed = [
      article({ title: 'Nvidia quarterly revenue beat estimates on data center demand', publishedAt: '2026-12-08T11:30:00Z' }),
      article({ title: 'Nvidia results: revenue rose to a record as estimates were beaten', url: 'https://www.cnbc.com/nvda-results', publisher: 'CNBC', publishedAt: '2026-12-08T11:40:00Z' }),
      article({ title: 'NVIDIA Corporation 8-K: Item 2.02 Results of operations', url: 'https://www.sec.gov/Archives/edgar/data/1045810/x/nvda-8k.htm', publisher: 'SEC EDGAR',
        text: 'NVIDIA announced financial results for the third quarter: record revenue of $35.1 billion.', publishedAt: '2026-12-08T12:00:00Z' }),
    ];
    await collectNews(db, deps(), { runId: 'collect', collectors: [fakeCollector('finnhub', [feed])] });
    await analyse(db, deps(), 'nvda', 'news_pm');

    const [beat] = await db.select().from(claimClusters);
    const [at75] = await db.select().from(newsScores).where(eq(newsScores.gate, 75));
    expect(at75.clusterIds).toEqual([beat.id]);

    const stats = await runDecisions(db, { runId: 'dec', asOf: ASOF }, { walletState });
    expect(stats).toMatchObject({ decisions: 1, intents: 1 });
    const [score] = await db.select().from(stockScores);
    expect(score).toMatchObject({ action: 'buy', S: 1, clusterIds: [beat.id] });
    const [intent] = await db.select().from(orderIntents);
    expect(intent).toMatchObject({ companyId: 'nvda', action: 'buy', route: 'execute' });
  });

  it('with no news collected, the score is E = 0 and the stock holds', async () => {
    await analyse(db, deps(), 'nvda', 'news_pm');
    const stats = await runDecisions(db, { runId: 'dec', asOf: ASOF }, { walletState });
    expect(stats).toMatchObject({ decisions: 1, intents: 0, holds: 1 });
  });
});
