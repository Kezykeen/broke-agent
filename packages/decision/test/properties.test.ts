// Property tests (PRD F10): fast-check throws thousands of random inputs at
// decide() and checks rules that must hold for every one of them.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DecisionInput } from '@broke-agent/contracts';
import { decide } from '../src/decide.ts';
import { engineConfig } from '../src/config.ts';
import { bigTech, makeInput, usdc } from './fixtures.ts';

const money = fc.bigInt({ min: 0n, max: usdc(1000) });
const score = fc.double({ min: -1, max: 1, noNaN: true });

const arbInput: fc.Arbitrary<DecisionInput> = fc.record({
  S: score, R: score,
  E: fc.double({ min: 0, max: 3, noNaN: true }),
  D: fc.double({ min: 0, max: 1, noNaN: true }),
  cashLeft: money, tokenHeld: fc.bigInt({ min: 0n, max: 10n ** 21n }),
  balance: money, allowance: money, spentToday: money, usdcTotal: fc.bigInt({ min: usdc(1), max: usdc(1000) }),
  paused: fc.boolean(), stale: fc.boolean(), authorized: fc.boolean(),
  gap: fc.double({ min: -0.1, max: 0.1, noNaN: true }),
  vol30: fc.double({ min: 0.05, max: 2, noNaN: true }),
  risk: fc.constantFrom('conservative' as const, 'balanced' as const, 'aggressive' as const),
  automation: fc.constantFrom('advisor' as const, 'copilot' as const, 'autopilot' as const),
}).map((p) => {
  const base = makeInput();
  const config = engineConfig();
  return makeInput({
    bucket: { ...bigTech, risk: p.risk, automation: p.automation, usdcTotal: p.usdcTotal },
    allocation: { ...bigTech.allocations[0], cashLeft: p.cashLeft, tokenHeld: p.tokenHeld },
    news: { ...base.news, gate: config.risk[p.risk].gate, S: p.S, E: p.E, D: p.D },
    research: { ...base.research, R: p.R, metrics: { ...base.research.metrics, vol30: p.vol30 } },
    quote: { ...base.quote, paused: p.paused, stale: p.stale, gap: p.gap },
    wallet: { ...base.wallet, usdcBalance: p.balance, allowanceLeft: p.allowance, authorized: p.authorized },
    spentToday: p.spentToday,
  });
});

describe('decide() properties', () => {
  it('never buys above cash left, daily cap left, allowance or balance', () => {
    fc.assert(fc.property(arbInput, (input) => {
      const amt = decide(input).intent?.usdcAmount;
      if (amt === undefined) return;
      const cap = (input.bucket.usdcTotal * BigInt(input.config.guardrails.dailyCapPct * 1e6)) / 1_000_000n;
      expect(amt).toBeLessThanOrEqual(input.allocation.cashLeft);
      expect(amt + input.spentToday).toBeLessThanOrEqual(cap);
      expect(amt).toBeLessThanOrEqual(input.wallet.allowanceLeft);
      expect(amt).toBeLessThanOrEqual(input.wallet.usdcBalance);
      expect(input.wallet.authorized).toBe(true);
    }), { numRuns: 2000 });
  });

  it('never sells more than the bucket holds', () => {
    fc.assert(fc.property(arbInput, (input) => {
      const amt = decide(input).intent?.tokenAmount;
      if (amt !== undefined) expect(amt).toBeLessThanOrEqual(input.allocation.tokenHeld);
    }), { numRuns: 2000 });
  });

  it('a paused token always holds', () => {
    fc.assert(fc.property(arbInput, (input) => {
      expect(decide({ ...input, quote: { ...input.quote, paused: true } }).intent).toBeUndefined();
    }), { numRuns: 1000 });
  });

  it('same input, same output', () => {
    fc.assert(fc.property(arbInput, (input) => {
      expect(decide(input)).toEqual(decide(structuredClone(input)));
    }), { numRuns: 500 });
  });

  it('only acts outside the dead zone, in the direction of F', () => {
    fc.assert(fc.property(arbInput, (input) => {
      const out = decide(input);
      if (!out.intent) return;
      expect(Math.abs(out.score.F)).toBeGreaterThan(input.config.deadZone);
      expect(out.intent.action).toBe(out.score.F > 0 ? 'buy' : 'sell');
    }), { numRuns: 2000 });
  });
});
