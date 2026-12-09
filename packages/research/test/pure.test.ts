// Pure functions: no database, no network.
import { describe, expect, it } from 'vitest';
import { computeR } from '../src/signal.ts';
import { sensitivityFromEvents } from '../src/sensitivity.ts';
import { confirmationScore, matchFiling } from '../src/check.ts';
import { buildQuote, toSharePrice, WAD } from '../src/quote.ts';
import { multiplierToWad, tickerFromSymbol } from '../src/sources/coinbase.ts';
import { pctMove, slotOf } from '../src/watch.ts';

describe('research signal R', () => {
  const flat = { close: 100, ma50: 100, ma200: 100, ret12m: 0, vol90: 0.25, drawdown: 0, pe: null, medianPe: null };

  it('is 0 for a flat, calm stock and stays inside -1..+1', () => {
    expect(computeR(flat).R).toBe(0);
    const best = computeR({ close: 150, ma50: 140, ma200: 100, ret12m: 1, vol90: 0.1, drawdown: 0, pe: 10, medianPe: 30 });
    const worst = computeR({ close: 50, ma50: 60, ma200: 100, ret12m: -0.8, vol90: 1.5, drawdown: 0.6, pe: 60, medianPe: 20 });
    expect(best.R).toBeGreaterThan(0.6);
    expect(worst.R).toBe(-1);
    expect(best.R).toBeLessThanOrEqual(1);
  });

  it('leaves out missing components and reweights the rest', () => {
    const r = computeR({ ...flat, close: 110, ma50: null, ma200: 100, ret12m: null, vol90: null, drawdown: null });
    expect(r.components.momentum).toBeNull();
    expect(r.R).toBe(1); // only trend is known, and it is fully positive
  });
});

describe('event sensitivity', () => {
  // 600 calm days moving 0.5% a day up and down, with jumps of 8% on event days
  const days = Array.from({ length: 600 }, (_, i) => `2024-${String(Math.floor(i / 28) % 12 + 1).padStart(2, '0')}-${String(i % 28 + 1).padStart(2, '0')}`).sort();
  const events = [100, 200, 300, 400, 500].map((i) => days[i]);
  let p = 100;
  const bars = days.map((date, i) => {
    p *= events.includes(date) ? 1.08 : i % 2 ? 1.005 : 0.995;
    return { date, close: p };
  });

  it('measures moves after past events against a normal move', () => {
    const s = sensitivityFromEvents(events, bars)!;
    expect(s.n).toBe(5);
    expect(s.mean1d).toBeGreaterThan(0.07);
    expect(s.relevance).toBe(1);
  });

  it('needs at least 4 events', () => {
    expect(sensitivityFromEvents(events.slice(0, 3), bars)).toBeNull();
  });
});

describe('cluster checks', () => {
  it('scores market confirmation in normal daily moves', () => {
    expect(confirmationScore(1, 0.04, 0.02, null)).toBe(1);      // +2 normal moves the claimed way
    expect(confirmationScore(1, 0, 0.02, null)).toBe(0.5);       // no move
    expect(confirmationScore(1, -0.04, 0.02, null)).toBe(0);     // the other way
    expect(confirmationScore(0, 0.04, 0.02, null)).toBe(0.5);    // a 'hold' claim cannot be confirmed by price
    expect(confirmationScore(1, 0.04, 0.02, 0.5)).toBe(0.75);    // half the normal volume halves the credit
  });

  it('matches the 8-K item a claim type would produce, inside the window', () => {
    const filings = [
      { form: '8-K', filingDate: '2026-11-19', accession: 'a', items: ['2.02', '9.01'], url: 'u1' },
      { form: '8-K', filingDate: '2026-11-25', accession: 'b', items: ['5.02'], url: 'u2' },
    ];
    expect(matchFiling(filings, 'earnings', '2026-11-18', '2026-11-20')?.url).toBe('u1');
    expect(matchFiling(filings, 'earnings', '2026-11-21', '2026-11-30')).toBeNull();
    expect(matchFiling(filings, 'leadership', '2026-11-21', '2026-11-30')?.url).toBe('u2');
    expect(matchFiling(filings, 'analyst', '2026-11-01', '2026-11-30')).toBeNull();
  });
});

describe('quotes and multiplier maths', () => {
  it('toSharePrice undoes the multiplier', () => {
    expect(toSharePrice(200_000_000n, 2n * WAD)).toBe(100_000_000n);
    expect(toSharePrice(190_000_000n, WAD)).toBe(190_000_000n);
  });

  it('reads the Coinbase symbol and multiplier', () => {
    expect(tickerFromSymbol('NVDAc')).toBe('NVDA');
    expect(tickerFromSymbol('BRK.Bc')).toBe('BRK.B');
    expect(multiplierToWad(undefined)).toBe(WAD);
    expect(multiplierToWad(1.0123)).toBe(1_012_300_000_000_000_000n);
  });

  const read = { nav: { answer: 19_000_000_000n, updatedAt: 1_765_200_000n }, multiplierWad: WAD, pendingMultiplierWad: 0n, effectiveAt: 0n,
    amountOut: 523_560_209_424_083_769n, blockNumber: 1n }; // $100 buys 0.5236 tokens: $191 a token
  const parts = { token: '0xt', companyId: 'nvda', side: 'buy' as const, decimals: 18, amountIn: 100_000_000n, read, pausedFeatures: [],
    hasFeed: true, offchainShareClose: null, now: new Date(1_765_200_000_000 + 600_000), navMaxAgeSec: 4 * 86400 };

  it('works out DEX price, NAV and the gap between them', () => {
    const q = buildQuote(parts);
    expect(q.nav).toBe(190_000_000n);
    expect(q.dex).toBe(191_000_000n);
    expect(q.gap).toBeCloseTo(0.00526, 4);
    expect(q.stale).toBe(false);
  });

  it('marks a quote stale when the NAV is old or no pool answers', () => {
    expect(buildQuote({ ...parts, now: new Date(1_765_200_000_000 + 5 * 86400_000) }).staleReason).toMatch(/NAV is 120h old/);
    expect(buildQuote({ ...parts, read: { ...read, amountOut: null } }).staleReason).toMatch(/no DEX pool quote/);
    expect(buildQuote({ ...parts, pausedFeatures: [3] }).paused).toBe(true);
  });

  it('prices tokens without a feed from the last close', () => {
    const q = buildQuote({ ...parts, hasFeed: false, read: { ...read, nav: null }, offchainShareClose: 190 });
    expect(q.referenceSource).toBe('offchain');
    expect(q.stale).toBe(false);
    expect(q.gap).toBeCloseTo(0.00526, 4);
  });
});

describe('price watch helpers', () => {
  it('rounds down to the 15-minute slot', () => {
    expect(slotOf(new Date('2026-12-08T14:44:59Z'))).toBe('2026-12-08T14:30:00.000Z');
  });
  it('measures the move of the underlying share', () => {
    expect(pctMove(210_000_000n, WAD, 200)).toBeCloseTo(5, 6);
    expect(pctMove(null, WAD, 200)).toBeNull();
  });
});

describe('share counts for market cap', async () => {
  const { sharesOutstanding } = await import('../src/sources/edgar.ts');
  const f = (concept: string, periodEnd: string, filed: string, value: number) => ({ concept, periodEnd, filed, form: '10-Q', value, unit: 'shares' });
  it('uses the dei total, and falls back for multi-class companies', () => {
    expect(sharesOutstanding([f('EntityCommonStockSharesOutstanding', '2026-10-20', '2026-10-30', 100), f('CommonStockSharesOutstanding', '2026-09-30', '2026-10-30', 99)], '2026-12-01')).toBe(100);
    expect(sharesOutstanding([f('CommonStockSharesOutstanding', '2026-06-30', '2026-07-23', 98), f('CommonStockSharesOutstanding', '2026-09-30', '2026-10-29', 99)], '2026-12-01')).toBe(99);
    expect(sharesOutstanding([f('CommonStockSharesOutstanding', '2026-09-30', '2026-10-29', 99)], '2026-10-01')).toBeNull(); // not filed yet
  });
});
