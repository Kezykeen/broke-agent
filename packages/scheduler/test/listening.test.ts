// news.collect -> listening.analyse -> decisions.run on one in-process Postgres:
// articles in, a news score Precious's decide() reads, an order intent out.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@broke-agent/db/pg/testing';
import {
  adminCommands, bucketAllocations, buckets, claimClusters, companies, newsScores, orderIntents, rawItems, researchSignals, stockScores, tokenMarks, tokens, type SystemDb,
} from '@broke-agent/db/pg';
import { analyse, collectNews, seedSources, type ListeningDeps } from '@broke-agent/listening';
import { SIGNAL_VERSION } from '@broke-agent/research';
import type { WalletSnapshot } from '@broke-agent/contracts';
import { runDecisions } from '../src/decisionsRun.ts';
import { cleanScenarios, runScenario, sendNews, SCENARIO_BUCKET } from '../src/scenarios.ts';
import { runNextAdminCommand } from '../src/adminCommands.ts';
import { commandSpec, validateArgs } from '../src/adminCommandSpec.ts';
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

// The three outcomes a fabricated news day should produce: buy (above), sell, and nothing.
describe('fabricated news scenarios', () => {
  const run = async (feed: ReturnType<typeof article>[]) => {
    await collectNews(db, deps(), { runId: 'collect', collectors: [fakeCollector('finnhub', [feed])] });
    await analyse(db, deps(), 'nvda', 'news_pm');
    const stats = await runDecisions(db, { runId: 'dec', asOf: ASOF }, { walletState });
    const [score] = await db.select().from(stockScores);
    const intents = await db.select().from(orderIntents);
    // the step decide() stopped at, if it held
    const stoppedAt = (score.trace as { step: string; passed: boolean }[]).find((t) => !t.passed)?.step;
    return { stats, score, intents, stoppedAt };
  };

  it('sell: a corroborated earnings miss on a stock the bucket holds', async () => {
    await db.update(bucketAllocations).set({ tokenHeld: 10n ** 18n }).where(eq(bucketAllocations.bucketId, 'b1'));   // holds 1 NVDAx
    const { score, intents } = await run([
      article({ title: 'Nvidia quarterly revenue missed estimates as data center sales slowed', publishedAt: '2026-12-08T11:30:00Z' }),
      article({ title: 'Nvidia results: revenue missed estimates for the quarter', url: 'https://www.cnbc.com/nvda-miss', publisher: 'CNBC', publishedAt: '2026-12-08T11:40:00Z' }),
      article({ title: 'NVIDIA Corporation 8-K: Item 2.02 Results of operations', url: 'https://www.sec.gov/Archives/edgar/data/1045810/x/nvda-8k-miss.htm', publisher: 'SEC EDGAR',
        text: 'NVIDIA announced quarterly results: revenue missed its own outlook.', publishedAt: '2026-12-08T12:00:00Z' }),
    ]);
    expect(score.S).toBeLessThan(0);
    expect(score.action).toBe('sell');
    expect(intents).toEqual([expect.objectContaining({ companyId: 'nvda', action: 'sell' })]);
  });

  it('nothing: a single rumour is too little evidence', async () => {
    const { score, intents, stoppedAt } = await run([
      article({ title: 'Rumour: Nvidia plans a record buyback, people familiar say', url: 'https://some-blog.example/nvda-buyback', publisher: 'Some Blog',
        publishedAt: '2026-12-08T11:30:00Z' }),
    ]);
    expect(score.action).toBe('hold');
    expect(stoppedAt).toBe('evidence');
    expect(intents).toEqual([]);
  });

  it('nothing: reputable sources report a beat and a miss at once, so the claims disagree', async () => {
    const { score, intents, stoppedAt } = await run([
      article({ title: 'Nvidia quarterly revenue beat estimates on data center demand', publishedAt: '2026-12-08T11:30:00Z' }),
      article({ title: 'Nvidia results: revenue rose to a record as estimates were beaten', url: 'https://www.cnbc.com/nvda-beat', publisher: 'CNBC', publishedAt: '2026-12-08T11:40:00Z' }),
      article({ title: 'Nvidia quarterly revenue missed estimates, analysts say', url: 'https://www.bloomberg.com/nvda-miss', publisher: 'Bloomberg', publishedAt: '2026-12-08T11:45:00Z' }),
      article({ title: 'Nvidia results: revenue missed estimates on weak gaming sales', url: 'https://www.wsj.com/nvda-miss', publisher: 'WSJ', publishedAt: '2026-12-08T11:50:00Z' }),
    ]);
    expect(score.action).toBe('hold');
    expect(stoppedAt).toBe('disagreement');
    expect(intents).toEqual([]);
  });
});

// cli scenario: the same three outcomes through runScenario, which stores the
// articles under collector 'scenario', decides only for its Copilot test bucket,
// and can remove everything it wrote.
describe('cli scenario', () => {
  it.each([['buy', 'buy'], ['sell', 'sell'], ['hold', 'hold'], ['conflict', 'hold']] as const)('%s scenario ends in %s', async (scenario, expected) => {
    const r = await runScenario(db, deps(), scenario, 'nvda', ASOF);
    expect(r).toMatchObject({ expected, got: expected, pass: true });
    if (expected !== 'hold') expect(r.intent).toMatchObject({ action: expected, route: 'suggest' });   // Copilot: never executed
    else expect(r.intent).toBeNull();
    // the real bucket b1 was not touched
    expect(await db.select().from(stockScores).where(eq(stockScores.bucketId, 'b1'))).toEqual([]);
  });

  it('clean removes the articles, their clusters, scores and the test bucket', async () => {
    await runScenario(db, deps(), 'buy', 'nvda', ASOF);
    const removed = await cleanScenarios(db);
    expect(removed).toMatchObject({ articles: 3, decisions: 1, orderIntents: 1 });
    expect(removed.clusters).toBeGreaterThan(0);
    expect(await db.select().from(rawItems)).toEqual([]);
    expect(await db.select().from(claimClusters)).toEqual([]);
    expect(await db.select().from(buckets).where(eq(buckets.id, SCENARIO_BUCKET))).toEqual([]);
  });

  it('targets a wallet\'s own Copilot plan, and clean leaves the plan but removes the untouched suggestion', async () => {
    await expect(runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'U', walletState })).rejects.toThrow(/Autopilot/);
    await db.update(buckets).set({ automation: 'copilot' }).where(eq(buckets.id, 'b1'));
    const r = await runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'U', walletState });
    expect(r).toMatchObject({ bucketId: 'b1', target: 'your plan', pass: true, intent: { action: 'buy', route: 'suggest' } });
    expect(await db.select().from(buckets).where(eq(buckets.id, SCENARIO_BUCKET))).toEqual([]);

    const removed = await cleanScenarios(db);
    expect(removed).toMatchObject({ decisions: 1, orderIntents: 1 });
    expect(await db.select().from(buckets).where(eq(buckets.id, 'b1'))).toHaveLength(1);

    // an approved trade keeps its history
    await runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'u', walletState });
    await db.update(orderIntents).set({ state: 'confirmed' });
    expect(await cleanScenarios(db)).toMatchObject({ decisions: 0, orderIntents: 0 });
    expect(await db.select().from(orderIntents)).toHaveLength(1);
  });

  it('refuses a plan that does not hold the stock', async () => {
    await db.update(buckets).set({ automation: 'copilot' }).where(eq(buckets.id, 'b1'));
    await db.insert(companies).values({ id: 'meta', ticker: 'META', isin: 'US30303M1027', name: 'Meta Platforms', aliases: ['META'], cik: 1326801, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' });
    await expect(runScenario(db, deps(), 'buy', 'meta', ASOF, { wallet: 'u' })).rejects.toThrow(/does not include META/);
  });
});

describe('rerunning decisions', () => {
  const later = (min: number) => new Date(ASOF.getTime() + min * 60_000);   // each run gets its own run id

  it('a failed trade does not block a new decision', async () => {
    await db.update(buckets).set({ automation: 'copilot' }).where(eq(buckets.id, 'b1'));
    const first = await runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'u', walletState });
    expect(first.intent).toMatchObject({ action: 'buy' });
    await db.update(orderIntents).set({ state: 'failed' });
    const retry = await runScenario(db, deps(), 'buy', 'nvda', later(1), { wallet: 'u', walletState });
    expect(retry.intent).toMatchObject({ action: 'buy', route: 'suggest' });
    const states = (await db.select().from(orderIntents)).map((r) => r.state).sort();
    expect(states).toEqual(['created', 'failed']);
  });

  it('a newer run supersedes an unapproved suggestion; no once-a-day limit', async () => {
    await db.update(buckets).set({ automation: 'copilot' }).where(eq(buckets.id, 'b1'));
    await runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'u', walletState });
    const again = await runScenario(db, deps(), 'buy', 'nvda', later(1), { wallet: 'u', walletState });
    expect(again).toMatchObject({ got: 'buy' });
    // One pending suggestion per stock, the newer one. (Scenario runs delete their old
    // unapproved rows; the scheduled run marks them expired instead.)
    const pending = (await db.select().from(orderIntents)).filter((r) => r.state === 'created')
    expect(pending).toHaveLength(1)
    expect(new Date(pending[0]!.createdAt).toISOString()).toBe(later(1).toISOString())
  });

  it('a trade under way is kept; the same signal again is old news, not a second buy', async () => {
    await db.update(buckets).set({ automation: 'copilot' }).where(eq(buckets.id, 'b1'));
    await runScenario(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'u', walletState });
    await db.update(orderIntents).set({ route: 'execute', state: 'submitted' });
    const after = await runScenario(db, deps(), 'buy', 'nvda', later(2), { wallet: 'u', walletState });
    expect(after).toMatchObject({ got: 'hold', stoppedAt: 'fresh_signal' });
    expect(await db.select().from(orderIntents)).toMatchObject([{ state: 'submitted' }]);
  });
});

describe('admin commands', () => {
  it('runs a queued command once and stores its output; a failure stores the error', async () => {
    await db.insert(adminCommands).values([
      { id: 'c1', command: 'scenario-clean', args: {}, status: 'queued', requestedBy: 'u', requestedAt: '2026-12-08T15:00:00Z' },
      { id: 'c2', command: 'nope', args: {}, status: 'queued', requestedBy: 'u', requestedAt: '2026-12-08T15:01:00Z' },
    ]);
    expect(await runNextAdminCommand(db)).toBe('c1');
    expect(await runNextAdminCommand(db)).toBe('c2');
    expect(await runNextAdminCommand(db)).toBeNull();
    const rows = await db.select().from(adminCommands);
    expect(rows.find((r) => r.id === 'c1')).toMatchObject({ status: 'done', output: { articles: 0 } });
    expect(rows.find((r) => r.id === 'c2')).toMatchObject({ status: 'failed', error: 'unknown command nope' });
  });

  it('validates arguments against the command list', () => {
    const spec = commandSpec('scenario')!;
    expect(validateArgs(spec, { scenario: 'buy', companyId: 'meta', target: 'mine' })).toEqual({ args: { scenario: 'buy', companyId: 'meta', target: 'mine' } });
    expect(validateArgs(spec, { scenario: 'moon', companyId: 'meta', target: 'mine' })).toMatchObject({ error: expect.stringMatching(/Scenario/) });
    expect(validateArgs(spec, { scenario: 'buy', target: 'mine' })).toEqual({ error: 'Company is required' });
    expect(validateArgs(commandSpec('prices')!, { date: 'today' })).toEqual({ error: 'Date must be YYYY-MM-DD' });
  });
});

// Admin → Send news to users: decided for REAL plans with their wallet check.
// Autopilot plans hand a trade to trades.execute; Copilot plans get a suggestion.
describe('send news to users', () => {
  const addCopilotPlan = async () => {
    await db.insert(buckets).values({ id: 'b2', userId: 'v', name: 'Steady', usdcTotal: usdc(100), risk: 'balanced', automation: 'copilot', status: 'active',
      permission: { usdcCap: '100000000', periodDays: 30, expires: '2027-01-07T00:00:00Z', hash: 'h', tokenPermissions: ['trade:nvda'] } });
    await db.insert(bucketAllocations).values({ bucketId: 'b2', companyId: 'nvda', pct: 100, cashLeft: usdc(100), tokenHeld: 0n });
  };

  it('buy news: the Autopilot plan queues a real trade, the Copilot plan gets a suggestion', async () => {
    await addCopilotPlan();
    const queued: string[] = [];
    const r = await sendNews(db, deps(), 'buy', 'nvda', ASOF, { walletState, enqueueTrade: async (k) => { queued.push(k); } });
    expect(r.plans).toHaveLength(2);
    const auto = r.plans.find((p) => p.bucketId === 'b1')!;
    const copilot = r.plans.find((p) => p.bucketId === 'b2')!;
    expect(auto).toMatchObject({ got: 'buy', automation: 'autopilot', queued: true, intent: { route: 'execute', action: 'buy' } });
    expect(copilot).toMatchObject({ got: 'buy', queued: false, intent: { route: 'suggest' } });
    expect(queued).toEqual([auto.intent!.key]);
  });

  it('one wallet: only that plan decides', async () => {
    await addCopilotPlan();
    const queued: string[] = [];
    const r = await sendNews(db, deps(), 'buy', 'nvda', ASOF, { wallet: 'V', walletState, enqueueTrade: async (k) => { queued.push(k); } });
    expect(r.plans.map((p) => p.bucketId)).toEqual(['b2']);
    expect(queued).toEqual([]);
  });

  it('hold news (one unverified rumour) trades nowhere', async () => {
    const queued: string[] = [];
    const r = await sendNews(db, deps(), 'hold', 'nvda', ASOF, { walletState, enqueueTrade: async (k) => { queued.push(k); } });
    expect(r.plans.map((p) => p.got)).toEqual(['hold']);
    expect(queued).toEqual([]);
  });

  it('a plan whose wallet check fails holds instead of trading', async () => {
    const broke = async (b: { id: string }): Promise<WalletSnapshot> => ({ ...(await walletState(b)), authorized: false });
    const r = await sendNews(db, deps(), 'buy', 'nvda', ASOF, { walletState: broke, enqueueTrade: async () => {} });
    expect(r.plans[0]).toMatchObject({ got: 'hold', stoppedAt: 'guardrail:authorized', queued: false });
  });

  it('says so when no plan holds the stock, or the wallet has none', async () => {
    await expect(sendNews(db, deps(), 'buy', 'nvda', ASOF, { wallet: '0xnobody', walletState })).rejects.toThrow(/no open plan/);
    await db.delete(bucketAllocations);
    await expect(sendNews(db, deps(), 'buy', 'nvda', ASOF, { walletState })).rejects.toThrow(/no open plan includes NVDA/);
  });
});
