import { describe, expect, it } from 'vitest';
import { canonicalize, intentKey } from '../src/canonical.ts';
import { explainDecision, fallbackReason } from '../src/explain.ts';
import { decide } from '../src/decide.ts';
import { makeInput } from './fixtures.ts';

describe('canonicalize (RFC 8785)', () => {
  it('sorts keys and drops whitespace', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'x'], c: { z: 1, y: 2 } })).toBe('{"a":[true,null,"x"],"b":1,"c":{"y":2,"z":1}}');
  });
  it('writes numbers the ECMAScript way and bigints as strings', () => {
    expect(canonicalize([1e21, 0.1, -0, 11000000n])).toBe('[1e+21,0.1,0,"11000000"]');
  });
  it('gives the same key whatever order the fields were built in', () => {
    const a = intentKey({ bucketId: 'b', companyId: 'nvda', asOf: '2026-12-08T12:00:00Z', engineVersion: 'v' });
    const b = intentKey({ engineVersion: 'v', asOf: '2026-12-08T12:00:00Z', companyId: 'nvda', bucketId: 'b' });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('explanations (F15)', () => {
  it('uses inference when wired, and falls back when it fails', async () => {
    const out = decide(makeInput());
    const infer = (async () => ({ reason: 'Nvidia beat earnings and the trend is up.' })) as never;
    expect(await explainDecision(out, 'r', infer)).toBe('Nvidia beat earnings and the trend is up.');
    const broken = (async () => { throw new Error('down'); }) as never;
    expect(await explainDecision(out, 'r', broken)).toBe(fallbackReason(out));
    expect(fallbackReason(out)).toBe('Buy $11.00 of NVDA: final score 0.51 (news 0.81, research 0.20).');
  });
});
