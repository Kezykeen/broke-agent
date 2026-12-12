// Fabricated news scenarios: push made-up articles through the REAL pipeline
// (model tagging, claim extraction, clustering, research check, decide()) and
// see whether the stock is bought, sold or left alone.
//
//   cli scenario <buy|sell|hold|conflict> [companyId]   default company: nvda
//   cli scenario clean                                   remove everything scenarios wrote
//
// Safety: the scenario decides only for its own test bucket (SCENARIO_BUCKET),
// set to Copilot, so any order intent is a suggestion and is never executed.
// Every article is stored with collector = 'scenario', which is how clean finds it.
import { and, desc, eq, inArray, like, ne, notInArray, or, sql } from 'drizzle-orm';
import {
  bucketAllocations, buckets, claimClusters, clusterItems, clusterState, collectorCursors, companies, newsScores,
  orderIntents, rawItems, stockScores, tokenMarks, type SystemDb,
} from '@broke-agent/db/pg';
import type { WalletSnapshot } from '@broke-agent/contracts';
import { analyse, collectNews, type CollectedItem, type Collector, type ListeningDeps } from '@broke-agent/listening';
import { runDecisions, type DecisionsDeps } from './decisionsRun.ts';

export const SCENARIO_BUCKET = 'scenario_bucket';
export const SCENARIO_COLLECTOR = 'scenario';
export const SCENARIOS = ['buy', 'sell', 'hold', 'conflict'] as const;
export type Scenario = (typeof SCENARIOS)[number];

const EXPECTED: Record<Scenario, 'buy' | 'sell' | 'hold'> = { buy: 'buy', sell: 'sell', hold: 'hold', conflict: 'hold' };
const usdc = (d: number) => BigInt(Math.round(d * 1e6));

interface Company { id: string; ticker: string; name: string }

/** Made-up articles, written like real coverage so the model reads them as it would real news. */
function articles(s: Scenario, c: Company, now: Date, nonce: string): CollectedItem[] {
  const at = (minAgo: number) => new Date(now.getTime() - minAgo * 60_000).toISOString();
  const n = c.name;
  const t = c.ticker;
  const item = (host: string, publisher: string, minAgo: number, title: string, text: string): CollectedItem => ({
    externalId: `${nonce}-${host}-${minAgo}`,
    url: `https://www.${host}/markets/broke-scenario-${nonce}-${minAgo}`,
    publisher, title, text, publishedAt: at(minAgo),
  });
  const beat = [
    item('reuters.com', 'Reuters', 50, `${n} quarterly revenue beats estimates on strong demand`,
      `${n} (${t}) reported quarterly revenue of $41.2 billion, ahead of analyst estimates of $38.5 billion, and raised its outlook for the next quarter. Shares rose 6% in extended trading.`),
    item('cnbc.com', 'CNBC', 40, `${t} stock jumps after ${n} tops Wall Street expectations`,
      `${n} beat on both revenue and earnings per share, posting adjusted EPS of $1.12 against $0.98 expected. Management said demand remained ahead of supply.`),
    item('sec.gov', 'SEC EDGAR', 30, `${n} 8-K: Item 2.02 Results of Operations and Financial Condition`,
      `${n} announced financial results for its fiscal quarter: record revenue of $41.2 billion, up 34% from a year ago, and a higher outlook.`),
  ];
  const miss = [
    item('reuters.com', 'Reuters', 50, `${n} quarterly revenue misses estimates, outlook cut`,
      `${n} (${t}) reported quarterly revenue of $33.1 billion, below analyst estimates of $38.5 billion, and cut its full-year outlook citing weaker orders. Shares fell 9% in extended trading.`),
    item('cnbc.com', 'CNBC', 40, `${t} stock sinks after ${n} misses and lowers guidance`,
      `${n} missed on revenue and earnings per share, posting adjusted EPS of $0.81 against $0.98 expected, and lowered guidance for the next two quarters.`),
    item('sec.gov', 'SEC EDGAR', 30, `${n} 8-K: Item 2.02 Results of Operations and Financial Condition`,
      `${n} announced financial results for its fiscal quarter: revenue of $33.1 billion, which missed its own outlook and is down 8% from a year ago, and a reduced outlook.`),
  ];
  switch (s) {
    case 'buy': return beat;
    case 'sell': return miss;
    case 'hold': return [
      item('stock-chatter-blog.example', 'Stock Chatter Blog', 45, `Rumour: ${n} could announce a huge buyback soon, sources say`,
        `Unconfirmed chatter suggests ${n} might be preparing a large share buyback. No company statement or filing supports this, and people familiar declined to give details.`),
    ];
    case 'conflict': return [beat[0], beat[1], miss[0], miss[1]];
  }
}

/** A collector that returns the scenario's articles once. */
const scenarioCollector = (items: CollectedItem[]): Collector => ({
  id: SCENARIO_COLLECTOR, intervalMinutes: 0, requires: [],
  async collect() { return { items, cursor: null }; },
});

/** The test bucket: $100 Balanced Copilot on one stock; for 'sell' it already holds 1 token. */
async function resetBucket(db: SystemDb, companyId: string, holds: boolean): Promise<void> {
  await db.delete(orderIntents).where(eq(orderIntents.bucketId, SCENARIO_BUCKET));
  await db.delete(stockScores).where(eq(stockScores.bucketId, SCENARIO_BUCKET));
  await db.delete(bucketAllocations).where(eq(bucketAllocations.bucketId, SCENARIO_BUCKET));
  await db.delete(buckets).where(eq(buckets.id, SCENARIO_BUCKET));
  await db.insert(buckets).values({
    id: SCENARIO_BUCKET, userId: 'scenario', name: 'News scenario test', usdcTotal: usdc(100), risk: 'balanced', automation: 'copilot', status: 'active',
    permission: { usdcCap: usdc(100).toString(), periodDays: 30, expires: new Date(Date.now() + 30 * 86400_000).toISOString(), hash: 'scenario', tokenPermissions: [`trade:${companyId}`] },
  });
  // tokenHeld is in micro-shares, as everywhere in the app: 1_000_000n = 1 share.
  await db.insert(bucketAllocations).values({ bucketId: SCENARIO_BUCKET, companyId, pct: 100, cashLeft: usdc(100), tokenHeld: holds ? 1_000_000n : 0n });
}

/** Remove every row a scenario wrote: articles, their analysis, clusters made only of them, scores, the bucket. */
export async function cleanScenarios(db: SystemDb): Promise<Record<string, number>> {
  const items = (await db.select({ id: rawItems.id }).from(rawItems).where(eq(rawItems.collector, SCENARIO_COLLECTOR))).map((r) => r.id);
  let clusters: string[] = [];
  if (items.length) {
    const touched = [...new Set((await db.select({ c: clusterItems.clusterId }).from(clusterItems).where(inArray(clusterItems.itemId, items)))
      .map((r) => r.c).filter((c): c is string => Boolean(c)))];
    // keep clusters that also hold real articles
    const shared = touched.length
      ? new Set((await db.select({ c: clusterItems.clusterId }).from(clusterItems)
        .where(and(inArray(clusterItems.clusterId, touched), notInArray(clusterItems.itemId, items)))).map((r) => r.c))
      : new Set<string | null>();
    clusters = touched.filter((c) => !shared.has(c));
    await db.delete(clusterItems).where(inArray(clusterItems.itemId, items));
    if (clusters.length) {
      await db.delete(claimClusters).where(inArray(claimClusters.id, clusters));
      await db.delete(clusterState).where(inArray(clusterState.clusterId, clusters));
    }
    await db.delete(rawItems).where(inArray(rawItems.id, items));
  }
  const scores = await db.delete(newsScores).where(like(newsScores.runId, 'scenario:%')).returning({ id: newsScores.runId });
  // Decisions a scenario made: everything on the test bucket, and on a real plan only the
  // scenario's own suggestions that were never acted on (an approved trade keeps its history).
  const scenarioScores = (await db.select({ id: stockScores.id }).from(stockScores).where(like(stockScores.runId, 'scenario:%'))).map((r) => r.id);
  const intents = await db.delete(orderIntents).where(or(
    eq(orderIntents.bucketId, SCENARIO_BUCKET),
    scenarioScores.length ? and(inArray(orderIntents.stockScoreId, scenarioScores), inArray(orderIntents.state, ['created', 'rejected'])) : sql`false`,
  )).returning({ k: orderIntents.key });
  const kept = new Set((await db.select({ id: orderIntents.stockScoreId }).from(orderIntents)).map((r) => r.id));
  const removable = scenarioScores.filter((id) => !kept.has(id));
  const decisions = await db.delete(stockScores).where(or(
    eq(stockScores.bucketId, SCENARIO_BUCKET),
    removable.length ? inArray(stockScores.id, removable) : sql`false`,
  )).returning({ id: stockScores.id });
  await db.delete(bucketAllocations).where(eq(bucketAllocations.bucketId, SCENARIO_BUCKET));
  await db.delete(buckets).where(eq(buckets.id, SCENARIO_BUCKET));
  await db.delete(collectorCursors).where(eq(collectorCursors.collector, SCENARIO_COLLECTOR));
  return { articles: items.length, clusters: clusters.length, newsScores: scores.length, decisions: decisions.length, orderIntents: intents.length };
}

export interface ScenarioResult {
  scenario: Scenario; companyId: string; bucketId: string; target: 'test plan' | 'your plan'; expected: 'buy' | 'sell' | 'hold'; got: 'buy' | 'sell' | 'hold' | 'no decision';
  pass: boolean; stored: number; analysed: { clustered: number; notNews: number; offTopic: number; rejected: number; failed: number }; newsScore: { S: number; E: number; D: number } | null;
  stoppedAt: string | null; trace: string[]; intent: { action: string; route: string; usdcAmount: string | null; tokenAmount: string | null } | null;
  skipped: string[];
}

export interface ScenarioOptions {
  /** Decide for this wallet's own plan (so the suggestion shows in its Approvals) instead of the test plan. */
  wallet?: string;
  /** Real wallet check for a wallet's plan; the test plan always uses a stub. */
  walletState?: DecisionsDeps['walletState'];
}

/** The wallet's active plan, checked so a scenario can only ever produce a suggestion on it. */
async function walletBucket(db: SystemDb, wallet: string, companyId: string): Promise<string> {
  const userId = wallet.trim().toLowerCase();
  const [b] = await db.select().from(buckets).where(and(eq(buckets.userId, userId), ne(buckets.status, 'closed')));
  if (!b) throw new Error(`no plan found for ${userId}: save a plan in the app first`);
  if (b.automation === 'autopilot') throw new Error('your plan is on Autopilot, which would trade without asking: switch it to Copilot in Settings first');
  const allocs = await db.select().from(bucketAllocations).where(and(eq(bucketAllocations.bucketId, b.id), eq(bucketAllocations.companyId, companyId)));
  if (!allocs.length) throw new Error(`your plan does not include ${companyId.toUpperCase()}: add it to your allocations in Settings first`);
  return b.id;
}

/**
 * Clean earlier scenario data, store the fabricated articles, run the real
 * analysis for the stock, then decide for one plan only: the test plan, or a
 * wallet's own plan when opts.wallet is given (Copilot or Advisor only).
 */
export async function runScenario(
  db: SystemDb, deps: ListeningDeps, scenario: Scenario, companyId = 'nvda', now = new Date(), opts: ScenarioOptions = {},
): Promise<ScenarioResult> {
  const [company] = await db.select({ id: companies.id, ticker: companies.ticker, name: companies.name }).from(companies).where(eq(companies.id, companyId));
  if (!company) throw new Error(`unknown company ${companyId}; run the universe build first`);

  const bucketId = opts.wallet ? await walletBucket(db, opts.wallet, companyId) : SCENARIO_BUCKET;
  await cleanScenarios(db);
  if (!opts.wallet) await resetBucket(db, companyId, scenario === 'sell');

  const nonce = now.getTime().toString(36);
  const collected = await collectNews(db, { ...deps, now: () => now }, { runId: `scenario:${nonce}`, collectors: [scenarioCollector(articles(scenario, company, now, nonce))] });
  const itemIds = (await db.select({ id: rawItems.id }).from(rawItems).where(eq(rawItems.collector, SCENARIO_COLLECTOR))).map((r) => r.id);
  const analysed = await analyse(db, { ...deps, now: () => now }, companyId, `scenario:${nonce}`, { itemIds });

  // Test plan: Copilot with a wallet stub that never touches the chain. A wallet's plan: its real wallet check.
  const stub = async (b: { id: string }): Promise<WalletSnapshot> =>
    ({ bucketId: b.id, usdcBalance: usdc(100), allowanceLeft: usdc(100), authorized: true, at: now.toISOString() });
  const walletState = opts.wallet ? (opts.walletState ?? stub) : stub;
  const runId = `scenario:${nonce}`;
  const stats = await runDecisions(db, { runId, asOf: now, companyId, bucketId }, { walletState, infer: deps.infer });

  const [score] = await db.select().from(stockScores).where(and(eq(stockScores.bucketId, bucketId), eq(stockScores.runId, runId)));
  const [intent] = score ? await db.select().from(orderIntents).where(eq(orderIntents.stockScoreId, score.id)) : [];
  const trace = (score?.trace ?? []) as { step: string; passed: boolean; detail: string }[];
  const got = score?.action ?? 'no decision';
  return {
    scenario, companyId, bucketId, target: opts.wallet ? 'your plan' : 'test plan', expected: EXPECTED[scenario], got, pass: got === EXPECTED[scenario],
    stored: collected.stored,
    analysed: { clustered: analysed.clustered, notNews: analysed.notNews, offTopic: analysed.offTopic, rejected: analysed.rejected, failed: analysed.failed },
    newsScore: score ? { S: score.S, E: score.E, D: score.D } : null,
    stoppedAt: trace.find((t) => !t.passed)?.step ?? null,
    trace: trace.map((t) => `${t.passed ? 'ok  ' : 'STOP'} ${t.step}: ${t.detail}`),
    intent: intent ? { action: intent.action, route: intent.route, usdcAmount: intent.usdcAmount?.toString() ?? null, tokenAmount: intent.tokenAmount?.toString() ?? null } : null,
    skipped: stats.skipped.map((s) => s.why),
  };
}

// ---------------------------------------------------------------------------
// Send news to users (admin Actions): the same fabricated articles, but decided
// for REAL plans with their real wallet check. Autopilot plans trade on their own
// (trades.execute, as on a real news day); Copilot and Advisor plans get a
// suggestion in Approvals. Admin → Trades and Admin → Errors show what happens.
// ---------------------------------------------------------------------------

export const NEWS_KINDS = ['buy', 'sell', 'hold'] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

export interface SendNewsOptions {
  /** One wallet's plan; omitted = every open plan that holds the stock. */
  wallet?: string;
  /** Real wallet check: chain USDC balance and spend permission status. */
  walletState: DecisionsDeps['walletState'];
  /** Hands an Autopilot order to trades.execute. Without it nothing executes. */
  enqueueTrade?: DecisionsDeps['enqueueTrade'];
  /** Reads fresh token prices when the newest is too old to trade on. */
  refreshPrices?: () => Promise<unknown>;
}

export interface SentNewsPlan {
  bucketId: string; userId: string; planName: string; automation: string;
  got: 'buy' | 'sell' | 'hold'; stoppedAt: string | null; trace: string[];
  intent: { key: string; action: string; route: string; usdcAmount: string | null; tokenAmount: string | null } | null;
  /** An Autopilot order was handed to trades.execute. */
  queued: boolean;
}

export interface SendNewsResult {
  news: NewsKind; companyId: string; expected: 'buy' | 'sell' | 'hold'; stored: number;
  analysed: ScenarioResult['analysed']; newsScore: { S: number; E: number; D: number } | null;
  pricesRefreshed: boolean; plans: SentNewsPlan[]; skipped: string[];
}

/** Older than this, the newest token price makes decide() hold (keep under PRICE_MAX_AGE_SEC). */
const PRICE_REFRESH_AFTER_MS = 10 * 60_000;

export async function sendNews(
  db: SystemDb, deps: ListeningDeps, news: NewsKind, companyId: string, now: Date, opts: SendNewsOptions,
): Promise<SendNewsResult> {
  if (!NEWS_KINDS.includes(news)) throw new Error(`news must be one of ${NEWS_KINDS.join(', ')}`);
  const [company] = await db.select({ id: companies.id, ticker: companies.ticker, name: companies.name }).from(companies).where(eq(companies.id, companyId));
  if (!company) throw new Error(`unknown company ${companyId}; run the universe build first`);

  let bucketId: string | undefined;
  if (opts.wallet) {
    const userId = opts.wallet.trim().toLowerCase();
    const [b] = await db.select().from(buckets).where(and(eq(buckets.userId, userId), ne(buckets.status, 'closed')));
    if (!b) throw new Error(`no open plan for ${userId}`);
    const held = await db.select().from(bucketAllocations).where(and(eq(bucketAllocations.bucketId, b.id), eq(bucketAllocations.companyId, companyId)));
    if (!held.length) throw new Error(`${userId}'s plan does not include ${company.ticker}`);
    bucketId = b.id;
  } else {
    const plans = await db.select({ id: buckets.id }).from(buckets)
      .innerJoin(bucketAllocations, eq(bucketAllocations.bucketId, buckets.id))
      .where(and(ne(buckets.status, 'closed'), ne(buckets.id, SCENARIO_BUCKET), eq(bucketAllocations.companyId, companyId)));
    if (!plans.length) throw new Error(`no open plan includes ${company.ticker}`);
  }

  // Earlier scenario news would otherwise be read again by this decision.
  await cleanScenarios(db);

  const nonce = now.getTime().toString(36);
  const runId = `scenario:${nonce}`;
  const collected = await collectNews(db, { ...deps, now: () => now }, { runId, collectors: [scenarioCollector(articles(news, company, now, nonce))] });
  const itemIds = (await db.select({ id: rawItems.id }).from(rawItems).where(eq(rawItems.collector, SCENARIO_COLLECTOR))).map((r) => r.id);
  const analysed = await analyse(db, { ...deps, now: () => now }, companyId, runId, { itemIds });

  // A stale price makes every plan hold; read a fresh one first.
  let pricesRefreshed = false;
  const [mark] = await db.select({ readAt: tokenMarks.readAt }).from(tokenMarks).where(eq(tokenMarks.companyId, companyId)).orderBy(desc(tokenMarks.slot)).limit(1);
  if (opts.refreshPrices && (!mark || now.getTime() - Date.parse(mark.readAt) > PRICE_REFRESH_AFTER_MS)) {
    await opts.refreshPrices();
    pricesRefreshed = true;
  }

  const queued = new Set<string>();
  const stats = await runDecisions(db, { runId, asOf: now, companyId, bucketId }, {
    walletState: opts.walletState, infer: deps.infer,
    enqueueTrade: async (key) => { await opts.enqueueTrade?.(key); if (opts.enqueueTrade) queued.add(key); },
  });

  const scores = await db.select({ s: stockScores, b: buckets }).from(stockScores)
    .innerJoin(buckets, eq(buckets.id, stockScores.bucketId)).where(eq(stockScores.runId, runId));
  const intents = scores.length
    ? await db.select().from(orderIntents).where(inArray(orderIntents.stockScoreId, scores.map((r) => r.s.id)))
    : [];
  const plans: SentNewsPlan[] = scores.map(({ s, b }) => {
    const trace = (s.trace ?? []) as { step: string; passed: boolean; detail: string }[];
    const i = intents.find((x) => x.stockScoreId === s.id);
    return {
      bucketId: b.id, userId: b.userId, planName: b.name, automation: b.automation,
      got: s.action as SentNewsPlan['got'], stoppedAt: trace.find((t) => !t.passed)?.step ?? null,
      trace: trace.map((t) => `${t.passed ? 'ok  ' : 'STOP'} ${t.step}: ${t.detail}`),
      intent: i ? { key: i.key, action: i.action, route: i.route, usdcAmount: i.usdcAmount?.toString() ?? null, tokenAmount: i.tokenAmount?.toString() ?? null } : null,
      queued: i ? queued.has(i.key) : false,
    };
  });
  const first = scores[0]?.s;
  return {
    news, companyId, expected: EXPECTED[news], stored: collected.stored,
    analysed: { clustered: analysed.clustered, notNews: analysed.notNews, offTopic: analysed.offTopic, rejected: analysed.rejected, failed: analysed.failed },
    newsScore: first ? { S: first.S, E: first.E, D: first.D } : null,
    pricesRefreshed, plans, skipped: stats.skipped.map((x) => `${x.bucketId}: ${x.why}`),
  };
}
