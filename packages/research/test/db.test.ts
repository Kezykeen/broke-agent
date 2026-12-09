// Database-backed tests on an in-process Postgres (PGlite). Each test gets a
// fresh, migrated database and fake HTTP answers: nothing leaves the machine.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createTestDb } from '@broke-agent/db/pg/testing';
import { companies, earningsEvents, eventSensitivity, metrics, prices, researchSignals, tokens, type SystemDb } from '@broke-agent/db/pg';
import { computeMetrics } from '../src/metrics.ts';
import { computeEventSensitivity, relevanceFor } from '../src/sensitivity.ts';
import { computeResearchSignals } from '../src/signal.ts';
import { createCheckCluster } from '../src/check.ts';
import { buildUniverse } from '../src/universe.ts';
import { BudgetExhausted, spendCall } from '../src/sources/alphaVantage.ts';
import { handleDataApi } from '../src/dataApi.ts';
import { updatePrices } from '../src/nightly.ts';
import { backtest } from '../src/backtest.ts';
import { researchEnv } from '../src/env.ts';
import { fakeFetch, seedBars, seedCompany, tradingDays } from './helpers.ts';

let db: SystemDb;
let close: () => Promise<void>;
beforeEach(async () => { ({ db, close } = await createTestDb()); });
afterEach(async () => { await close(); });

const env = researchEnv({ SEC_USER_AGENT: 'test test@example.com' });
const days = tradingDays('2025-01-01', 320);

describe('metrics (SQL window functions)', () => {
  it('computes averages, volatility, drawdown and beta, and leaves short windows empty', async () => {
    // SPY moves +-1% on alternate days; AAA moves exactly twice as much, so beta = 2
    const spy = (i: number) => 100 * Math.exp(0.01 * (i % 2 ? 1 : 0));
    const aaa = (i: number) => 100 * Math.exp(0.02 * (i % 2 ? 1 : 0));
    await seedBars(db, 'SPY', days, spy);
    await seedBars(db, 'AAA', days, aaa);
    await computeMetrics(db, '1900-01-01');

    const rows = await db.select().from(metrics).where(eq(metrics.symbol, 'AAA')).orderBy(metrics.date);
    expect(rows[10].ma50).toBeNull();                       // not 50 days yet
    expect(rows[49].ma50).toBeCloseTo((100 * 25 + 100 * Math.exp(0.02) * 25) / 50, 6);
    expect(rows[300].beta).toBeCloseTo(2, 6);
    expect(rows[300].vol30).toBeGreaterThan(0.3);
    expect(rows[300].drawdown).toBeGreaterThanOrEqual(0);
    expect(rows[300].ret12m).toBeCloseTo(aaa(300) / aaa(48) - 1, 6);
  });
});

describe('research.compute', () => {
  it('writes R, metrics and event sensitivity per company, using only past events', async () => {
    await seedCompany(db);
    await seedBars(db, 'SPY', days, (i) => 100 + i * 0.05);
    await seedBars(db, 'NVDA', days, (i) => 100 + i * 0.3 + (i % 2 ? 1 : -1));
    await db.insert(earningsEvents).values([
      ...[40, 100, 160, 220].map((i) => ({ symbol: 'NVDA', date: days[i], source: 'test' })),
      { symbol: 'NVDA', date: '2030-01-01', source: 'test' }, // a "future" event must be ignored
    ]);
    await computeMetrics(db, '1900-01-01');
    const asOf = days[310];
    await computeEventSensitivity(db, 'nvda', 'NVDA', asOf);
    const [earn] = await db.select().from(eventSensitivity).where(and(eq(eventSensitivity.companyId, 'nvda'), eq(eventSensitivity.claimType, 'earnings')));
    expect(earn.source).toBe('history');
    expect(earn.n).toBe(4);
    expect((await relevanceFor(db, 'nvda', 'deal', asOf)).source).toBe('prior');

    expect(await computeResearchSignals(db, asOf)).toBe(1);
    const [sig] = await db.select().from(researchSignals);
    expect(sig.R).toBeGreaterThan(0);               // a steady uptrend
    expect(sig.date).toBe(asOf);
    expect(sig.eventSensitivity.find((e) => e.claimType === 'earnings')).toBeDefined();
  });
});

describe('checkCluster', () => {
  it('finds the primary filing, judges the price move, and respects asOf', async () => {
    await seedCompany(db);
    await seedBars(db, 'SPY', days, () => 100);
    await seedBars(db, 'NVDA', days, (i) => (i < 300 ? 100 * (i % 2 ? 1.01 : 0.99) : 106)); // jumps after day 300
    await computeMetrics(db, '1900-01-01');
    const fetchFn = fakeFetch({
      'https://data.sec.gov/submissions/': { filings: { recent: {
        form: ['8-K', '8-K'], filingDate: [days[300], days[305]], accessionNumber: ['0001-26-1', '0001-26-2'],
        items: ['2.02,9.01', '5.02'], primaryDocument: ['a.htm', 'b.htm'] } } },
    });
    const check = createCheckCluster(db, { env, fetchFn });
    const res = await check({ companyId: 'nvda', claimType: 'earnings', firstSeen: `${days[300]}T13:00:00Z`, claim: 'beat', direction: 1, asOf: `${days[302]}T15:00:00Z` });
    expect(res.primaryMatch).toBe(1);
    expect(res.primaryUrl).toContain('a.htm');
    expect(res.marketConfirmation).toBe(1);
    expect(res.relevance).toBe(0.6); // no history yet: the earnings prior

    const before = await check({ companyId: 'nvda', claimType: 'leadership', firstSeen: `${days[300]}T13:00:00Z`, claim: 'CFO quits', direction: -1, asOf: `${days[302]}T15:00:00Z` });
    expect(before.primaryMatch).toBe(0); // the 5.02 was filed after asOf
  });
});

describe('universe build', () => {
  it('keeps the top N by market cap that have a NAV feed, and marks the rest', async () => {
    const tok = (symbol: string, addr: string, nav: number, extra = {}) => ({
      contract_address: addr, symbol, name: symbol, decimals: 18, isin: `US${symbol}`, nav_price: nav, multiplier: 1, ...extra });
    const fetchFn = fakeFetch({
      'https://api.coinbase.com/v1/tokenized-stocks/nav-feeds': { nav_feeds: [
        { contract_address: '0xA', nav_feed_address: '0xfA' }, { contract_address: '0xB', nav_feed_address: '0xfB' },
        { contract_address: '0xC', nav_feed_address: '0xfC' }, { contract_address: '0xP', nav_feed_address: '0xfP' }] },
      'https://api.coinbase.com/v1/tokenized-stocks': { tokens: [
        tok('BIGc', '0xA', 100), tok('MIDc', '0xB', 50), tok('SMALLc', '0xC', 10), tok('NOFEEDc', '0xD', 10),
        tok('PAUSEDc', '0xP', 500, { paused_features: [1] })] },
      'https://www.sec.gov/files/company_tickers.json': {
        0: { cik_str: 1, ticker: 'BIG' }, 1: { cik_str: 2, ticker: 'MID' }, 2: { cik_str: 3, ticker: 'SMALL' }, 3: { cik_str: 4, ticker: 'PAUSED' } },
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001': { facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-09-30', filed: '2026-10-30', form: '10-Q', val: 1e9 }] } } } } },
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000002': { facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-09-30', filed: '2026-10-30', form: '10-Q', val: 1e9 }] } } } } },
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000003': { facts: { dei: { EntityCommonStockSharesOutstanding: { units: { shares: [{ end: '2026-09-30', filed: '2026-10-30', form: '10-Q', val: 1e9 }] } } } } },
    });
    await seedCompany(db, 'old', 'OLD', null);

    const res = await buildUniverse(db, { env: { ...env, universeSize: 2 }, fetchFn, now: new Date('2026-12-06T00:00:00Z') });
    expect(res.tradable.sort()).toEqual(['big', 'mid']);
    expect(res.watchOnly.sort()).toEqual(['nofeed', 'paused', 'small']);
    expect(res.notListed).toBe(1);
    const [big] = await db.select().from(companies).where(eq(companies.id, 'big'));
    expect(big.rank).toBe(1);
    expect(big.aliases).toContain('BIGc');
    const [t] = await db.select().from(tokens).where(eq(tokens.address, '0xD'));
    expect(t.navFeedAddress).toBeNull();
  });
});

describe('budgets, caching and no look-ahead', () => {
  it('Alpha Vantage stops at 25 calls a day', async () => {
    for (let i = 0; i < 25; i++) await spendCall(db, 'alphavantage', 25, new Date('2026-12-08T10:00:00Z'));
    await expect(spendCall(db, 'alphavantage', 25, new Date('2026-12-08T11:00:00Z'))).rejects.toBeInstanceOf(BudgetExhausted);
    await expect(spendCall(db, 'alphavantage', 25, new Date('2026-12-09T00:00:01Z'))).resolves.toBe(1); // new day
  });

  it('/data/prices caches upstream calls and lets a paywall refuse', async () => {
    const fetchFn = fakeFetch({ 'https://query1.finance.yahoo.com/': { chart: { result: [{ meta: { gmtoffset: 0 }, timestamp: [1765152000], indicators: { quote: [{ close: [190] }] } }] } } });
    const p = new URLSearchParams({ symbol: 'NVDA' });
    expect((await handleDataApi(db, 'GET', '/data/prices', p, { env, fetchFn })).status).toBe(200);
    expect((await handleDataApi(db, 'GET', '/data/prices', p, { env, fetchFn })).status).toBe(200);
    expect(fetchFn.calls.length).toBe(1);
    const paywall = async () => ({ status: 402, body: { error: 'payment required' } });
    expect((await handleDataApi(db, 'GET', '/data/prices', p, { env, fetchFn, paywall })).status).toBe(402);
    expect((await handleDataApi(db, 'GET', '/data/prices', new URLSearchParams(), { env, fetchFn })).status).toBe(400);
  });

  it('the nightly update never stores a bar dated after the run date', async () => {
    await seedCompany(db);
    const source = async () => [{ date: '2026-12-07', open: null, high: null, low: null, close: 1, volume: null }, { date: '2026-12-09', open: null, high: null, low: null, close: 2, volume: null }];
    const res = await updatePrices(db, { env, source, date: '2026-12-08' });
    expect(res.updated).toEqual(['SPY', 'NVDA']);
    const rows = await db.select().from(prices).where(eq(prices.symbol, 'NVDA'));
    expect(rows.map((r) => r.date)).toEqual(['2026-12-07']);
  });
});

describe('backtest', () => {
  it('replays a steady uptrend and compares with DCA', async () => {
    await seedBars(db, 'SPY', days, () => 100);
    await seedBars(db, 'UP', days, (i) => 100 * 1.003 ** i * (i % 2 ? 1.01 : 0.99));
    await computeMetrics(db, '1900-01-01');
    const res = await backtest(db, { symbol: 'UP', from: days[260], to: days[319], budgetUsd: 1000 });
    expect(res.days).toBe(60);
    expect(res.agent.trades).toBeGreaterThan(0);
    expect(res.agent.cashLeft).toBeLessThan(1000);
    expect(res.dca.value).toBeGreaterThan(1000);
  });
});
