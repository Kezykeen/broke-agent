import { describe, expect, it } from 'vitest';
import { decide } from '../src/decide.ts';
import { engineConfig } from '../src/config.ts';
import { intentKey } from '../src/canonical.ts';
import { bigTech, makeInput, morningNews, quote, usdc } from './fixtures.ts';

const failedStep = (out: ReturnType<typeof decide>) => out.trace.find((t) => !t.passed)?.step;

describe('System Map worked example (PRD acceptance criterion 1)', () => {
  it('morning run holds and flags disagreement 0.65', () => {
    const out = decide(makeInput({ news: morningNews, runId: 'run_morning' }));
    expect(out.intent).toBeUndefined();
    expect(out.score.D).toBeCloseTo(0.65, 2);
    expect(out.score.S).toBeCloseTo(0.30, 2);
    expect(failedStep(out)).toBe('disagreement');
    expect(out.trace.at(-1)?.detail).toMatch(/^FLAG/);
  });

  it('afternoon event run gives F = +0.51 and an $11 Nvidia buy on Autopilot', () => {
    const out = decide(makeInput());
    expect(out.score.S).toBeCloseTo(0.81, 2);
    expect(out.score.F).toBe(0.51);
    expect(out.intent?.action).toBe('buy');
    expect(out.intent?.usdcAmount).toBe(usdc(11));
    expect(out.intent?.route).toBe('execute');
    expect(out.intent?.key).toBe(intentKey({ bucketId: bigTech.id, companyId: 'nvda', asOf: makeInput().asOf, engineVersion: engineConfig().engineVersion }));
  });
});

describe('holds', () => {
  it('holds inside the dead zone', () => {
    const out = decide(makeInput({ news: { ...makeInput().news, S: 0.3 }, research: { ...makeInput().research, R: 0.2 } }));
    expect(out.score.F).toBe(0.25);
    expect(failedStep(out)).toBe('dead_zone');
  });

  it('holds on too little evidence', () => {
    const out = decide(makeInput({ news: { ...makeInput().news, E: 0.2 } }));
    expect(failedStep(out)).toBe('evidence');
  });

  it('uses F = R on a quiet day only when the config says so', () => {
    const quiet = { ...makeInput().news, S: 0, E: 0, D: 0, clusterIds: [] };
    const research = { ...makeInput().research, R: 0.6 };
    expect(failedStep(decide(makeInput({ news: quiet, research })))).toBe('evidence');
    const config = { ...engineConfig(), quietDayResearchOnly: true };
    const out = decide(makeInput({ news: quiet, research, config }));
    expect(out.score.F).toBe(0.6);
    expect(out.intent?.action).toBe('buy');
  });

  it('holds a paused token and an inactive bucket', () => {
    expect(failedStep(decide(makeInput({ quote: { ...quote, paused: true } })))).toBe('token_not_paused');
    expect(failedStep(decide(makeInput({ bucket: { ...bigTech, status: 'paused' } })))).toBe('bucket_active');
  });

  it('can buy again the same day when the signal is fresh (no once-a-day rule)', () => {
    const earlier = { action: 'buy' as const, F: 0.3, at: '2026-12-08T11:00:00Z', reArmed: false };
    const out = decide(makeInput({ lastAction: earlier }));
    expect(out.trace.some((t) => t.step === 'once_per_day')).toBe(false);
    expect(failedStep(decide(makeInput({ lastAction: { ...earlier, F: out.score.F } })))).toBe('fresh_signal');
  });

  it('does not buy again on old news, unless F moved 0.15 or re-armed', () => {
    const yesterday = { action: 'buy' as const, F: 0.45, at: '2026-12-07T11:00:00Z', reArmed: false };
    expect(failedStep(decide(makeInput({ lastAction: yesterday })))).toBe('fresh_signal');
    expect(decide(makeInput({ lastAction: { ...yesterday, F: 0.35 } })).intent?.action).toBe('buy');
    expect(decide(makeInput({ lastAction: { ...yesterday, reArmed: true } })).intent?.action).toBe('buy');
  });
});

describe('guardrails', () => {
  it('blocks stale and gapped prices', () => {
    expect(failedStep(decide(makeInput({ quote: { ...quote, stale: true, staleReason: 'NAV 5 days old' } })))).toBe('guardrail:stale_price');
    expect(failedStep(decide(makeInput({ quote: { ...quote, quotedAt: '2026-12-08T13:00:00Z' } })))).toBe('guardrail:stale_price');
    expect(failedStep(decide(makeInput({ quote: { ...quote, gap: 0.05 } })))).toBe('guardrail:price_gap');
    expect(decide(makeInput({ quote: { ...quote, gap: 0.03, referenceSource: 'offchain' } })).intent).toBeDefined();
  });

  it('cuts the buy to the daily cap, allowance and balance', () => {
    expect(decide(makeInput({ spentToday: usdc(20) })).intent?.usdcAmount).toBe(usdc(5));
    expect(decide(makeInput({ wallet: { ...makeInput().wallet, allowanceLeft: usdc(3) } })).intent?.usdcAmount).toBe(usdc(3));
    expect(decide(makeInput({ wallet: { ...makeInput().wallet, usdcBalance: usdc(2) } })).intent?.usdcAmount).toBe(usdc(2));
  });

  it('holds when the cut leaves less than the minimum trade, or permission is gone', () => {
    expect(failedStep(decide(makeInput({ spentToday: usdc(24.5) })))).toBe('guardrail:min_trade');
    expect(failedStep(decide(makeInput({ wallet: { ...makeInput().wallet, authorized: false } })))).toBe('guardrail:authorized');
  });

  it('shrinks buys for jumpy stocks', () => {
    const jumpy = { ...makeInput().research, metrics: { ...makeInput().research.metrics, vol30: 1.2 } };
    expect(decide(makeInput({ research: jumpy })).intent?.usdcAmount).toBe(usdc(5.5));
  });
});

describe('sells and routing', () => {
  const bearish = { ...makeInput().news, S: -0.82 }; // with R = -0.2, F = -0.51: the mirror of the $11 buy
  const holding = { ...bigTech.allocations[0], tokenHeld: 100_000_000_000_000_000n }; // 0.1 token

  it('sells part of the holding', () => {
    const out = decide(makeInput({ news: bearish, research: { ...makeInput().research, R: -0.2 }, allocation: holding }));
    expect(out.intent?.action).toBe('sell');
    expect(out.intent?.tokenAmount).toBe(22_000_000_000_000_000n); // 22% of 0.1 token
    expect(out.intent?.route).toBe('execute');
  });

  it('holds a sell when nothing is held', () => {
    expect(failedStep(decide(makeInput({ news: bearish, research: { ...makeInput().research, R: -0.2 } })))).toBe('guardrail:min_trade');
  });

  it('asks the user when not on Autopilot, or when Autopilot has no sell permission', () => {
    expect(decide(makeInput({ bucket: { ...bigTech, automation: 'copilot' } })).intent?.route).toBe('suggest');
    const noSell = { ...bigTech, permission: { ...bigTech.permission, tokenPermissions: [] } };
    const out = decide(makeInput({ bucket: noSell, news: bearish, research: { ...makeInput().research, R: -0.2 }, allocation: holding }));
    expect(out.intent?.route).toBe('suggest');
  });
});

describe('wiring errors', () => {
  it('throws when the news score is at the wrong gate for the bucket', () => {
    expect(() => decide(makeInput({ news: { ...makeInput().news, gate: 65 } }))).toThrow(/gate/);
  });
});
