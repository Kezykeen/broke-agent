// decisions.run end to end on an in-process Postgres: tables in, intents out.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '@broke-agent/db/pg/testing';
import {
  bucketAllocations, buckets, companies, newsScores, orderIntents, researchSignals, stockScores, tokenMarks, tokens, type SystemDb,
} from '@broke-agent/db/pg';
import { SIGNAL_VERSION } from '@broke-agent/research';
import type { WalletSnapshot } from '@broke-agent/contracts';
import { runDecisions } from '../src/decisionsRun.ts';
import { isoWeek, keys } from '../src/jobs.ts';

let db: SystemDb;
let close: () => Promise<void>;
const usdc = (d: number) => BigInt(Math.round(d * 1e6));
const ASOF = new Date('2026-12-08T15:00:00Z');
const metricsRow = { ma50: 180, ma200: 160, ret12m: 0.35, vol30: 0.45, vol90: 0.5, drawdown: 0.08, beta: 1.7 };

const walletState = async (b: { id: string }): Promise<WalletSnapshot> =>
  ({ bucketId: b.id, usdcBalance: usdc(100), allowanceLeft: usdc(100), authorized: true, at: ASOF.toISOString() });

async function seed() {
  for (const [id, t, addr] of [['nvda', 'NVDA', '0xN'], ['aapl', 'AAPL', '0xA']]) {
    await db.insert(companies).values({ id, ticker: t, isin: `US${t}`, name: t, aliases: [t], status: 'tradable', updatedAt: '2026-12-06T00:00:00Z' });
    await db.insert(tokens).values({ address: addr, companyId: id, symbol: `${t}c`, decimals: 18, multiplierWad: 10n ** 18n, navFeedAddress: '0xF', updatedAt: '2026-12-06T00:00:00Z' });
    await db.insert(tokenMarks).values({ token: addr, slot: '2026-12-08T14:45:00Z', companyId: id, dex: usdc(190.4), nav: usdc(190), gap: 0.0021,
      stale: false, paused: false, referenceSource: 'nav', multiplierWad: 10n ** 18n, readAt: '2026-12-08T14:45:00Z' });
    await db.insert(researchSignals).values({ companyId: id, date: '2026-12-07', signalVersion: SIGNAL_VERSION, R: id === 'nvda' ? 0.2 : 0, components: {}, metrics: metricsRow, eventSensitivity: [] });
  }
  await db.insert(buckets).values({ id: 'b1', userId: 'u', name: 'Big Tech', usdcTotal: usdc(100), risk: 'balanced', automation: 'autopilot', status: 'active',
    permission: { usdcCap: '100000000', periodDays: 30, expires: '2027-01-07T00:00:00Z', hash: 'h', tokenPermissions: ['trade:nvda', 'trade:aapl'] } });
  await db.insert(bucketAllocations).values([
    { bucketId: 'b1', companyId: 'nvda', pct: 50, cashLeft: usdc(50), tokenHeld: 0n },
    { bucketId: 'b1', companyId: 'aapl', pct: 50, cashLeft: usdc(50), tokenHeld: 0n },
  ]);
  // Alex's afternoon news score for NVDA at the Balanced gate (System Map worked example)
  await db.insert(newsScores).values({ companyId: 'nvda', runId: 'news_pm', gate: 75, S: 0.6 / 0.74, E: 0.74, D: 0, clusterIds: [], createdAt: '2026-12-08T14:50:00Z' });
}

beforeEach(async () => { ({ db, close } = await createTestDb()); await seed(); });
afterEach(async () => { await close(); });

describe('decisions.run', () => {
  it('turns the worked example into one $11 NVDA buy and hands it to trades.execute', async () => {
    const sent: string[] = [];
    const stats = await runDecisions(db, { runId: 'r1', asOf: ASOF }, { walletState, enqueueTrade: async (k) => { sent.push(k); } });
    expect(stats).toMatchObject({ decisions: 2, intents: 1, holds: 1, duplicates: 0 });
    const [intent] = await db.select().from(orderIntents);
    expect(intent).toMatchObject({ companyId: 'nvda', action: 'buy', usdcAmount: usdc(11), route: 'execute', state: 'created', runDate: '2026-12-08' });
    expect(intent.reason).toBe('Buy $11.00 of NVDA: final score 0.51 (news 0.81, research 0.20).');
    expect(sent).toEqual([intent.key]);
    const [hold] = await db.select().from(stockScores).where(eq(stockScores.companyId, 'aapl'));
    expect(hold.action).toBe('hold');
  });

  it('re-running the same day creates no second buy (PRD acceptance criterion)', async () => {
    const sent: string[] = [];
    const deps = { walletState, enqueueTrade: async (k: string) => { sent.push(k); } };
    await runDecisions(db, { runId: 'r1', asOf: ASOF }, deps);
    const again = await runDecisions(db, { runId: 'r2', asOf: new Date('2026-12-08T16:00:00Z') }, deps);
    expect(again.intents).toBe(0);
    expect(await db.select().from(orderIntents)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('an event run with companyId only decides that stock', async () => {
    const stats = await runDecisions(db, { runId: 'ev', asOf: ASOF, companyId: 'aapl' }, { walletState });
    expect(stats.decisions).toBe(1);
    expect(await db.select().from(orderIntents)).toHaveLength(0);
  });

  it('never reads rows dated after asOf (PRD acceptance criterion)', async () => {
    // tonight's research row and a later news score both say "sell"; neither may be seen
    await db.insert(researchSignals).values({ companyId: 'nvda', date: '2026-12-08', signalVersion: SIGNAL_VERSION, R: -1, components: {}, metrics: metricsRow, eventSensitivity: [] });
    await db.insert(newsScores).values({ companyId: 'nvda', runId: 'news_late', gate: 75, S: -1, E: 2, D: 0, clusterIds: [], createdAt: '2026-12-08T15:30:00Z' });
    await db.insert(tokenMarks).values({ token: '0xN', slot: '2026-12-08T15:15:00Z', companyId: 'nvda', dex: usdc(1), nav: usdc(190), gap: -0.99,
      stale: false, paused: false, referenceSource: 'nav', readAt: '2026-12-08T15:15:00Z' });
    await runDecisions(db, { runId: 'r1', asOf: ASOF }, { walletState });
    const [intent] = await db.select().from(orderIntents);
    expect(intent).toMatchObject({ action: 'buy', usdcAmount: usdc(11) });
  });

  it('holds and flags when claims disagree (morning run)', async () => {
    await db.delete(newsScores);
    // the 14:45 mark is in the future at 11:05, so give the morning run its own mark
    await db.insert(tokenMarks).values({ token: '0xN', slot: '2026-12-08T11:00:00Z', companyId: 'nvda', dex: usdc(190.4), nav: usdc(190), gap: 0.0021,
      stale: false, paused: false, referenceSource: 'nav', readAt: '2026-12-08T11:00:00Z' });
    await db.insert(newsScores).values({ companyId: 'nvda', runId: 'news_am', gate: 75, S: 0.31 / 1.03, E: 1.03, D: 1 - 0.31 / 0.89, clusterIds: [], createdAt: '2026-12-08T11:00:00Z' });
    await runDecisions(db, { runId: 'am', asOf: new Date('2026-12-08T11:05:00Z') }, { walletState });
    const [score] = await db.select().from(stockScores).where(eq(stockScores.companyId, 'nvda'));
    expect(score.action).toBe('hold');
    expect(JSON.stringify(score.trace)).toContain('FLAG');
  });

  it('skips a stock with no price mark instead of guessing', async () => {
    await db.delete(tokenMarks).where(eq(tokenMarks.companyId, 'aapl'));
    const stats = await runDecisions(db, { runId: 'r1', asOf: ASOF }, { walletState });
    expect(stats.skipped).toEqual([{ bucketId: 'b1', companyId: 'aapl', why: 'no price mark yet' }]);
  });
});

describe('job keys', () => {
  it('match the PRD job table', () => {
    expect(isoWeek(new Date('2026-12-08T00:00:00Z'))).toBe('2026-W50');
    expect(isoWeek(new Date('2027-01-01T00:00:00Z'))).toBe('2026-W53');
    expect(keys.decisions(ASOF)).toBe('decisions:2026-12-08');
    expect(keys.decisions(ASOF, 'nvda', 'price_move')).toBe('decisions:nvda:price_move');
    expect(keys.trade('abc')).toBe('trade:abc');
  });
});
