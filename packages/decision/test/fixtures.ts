// The System Map's worked example as test data: one day, Nvidia, the "Big Tech"
// bucket ($100, Nvidia and Apple 50/50, Balanced, Autopilot, nothing bought yet).
import type { Bucket, DecisionInput, LiveQuote, NewsScore, ResearchSignal } from '@broke-agent/contracts';
import { engineConfig } from '../src/config.ts';

export const usdc = (dollars: number) => BigInt(Math.round(dollars * 1e6));

export const bigTech: Bucket = {
  id: 'bucket_bigtech', userId: '0x1111111111111111111111111111111111111111', name: 'Big Tech',
  usdcTotal: usdc(100), risk: 'balanced', automation: 'autopilot',
  allocations: [
    { companyId: 'nvda', pct: 50, cashLeft: usdc(50), tokenHeld: 0n },
    { companyId: 'aapl', pct: 50, cashLeft: usdc(50), tokenHeld: 0n },
  ],
  permission: { usdcCap: usdc(100), periodDays: 30, expires: '2027-01-07T00:00:00Z', hash: 'perm_x', tokenPermissions: ['trade:nvda', 'trade:aapl'] },
  status: 'active',
};

export const research: ResearchSignal = {
  companyId: 'nvda', date: '2026-12-07', R: 0.2,
  metrics: { ma50: 180, ma200: 160, ret12m: 0.35, vol30: 0.45, vol90: 0.5, drawdown: 0.08, beta: 1.7 },
  eventSensitivity: [{ claimType: 'earnings', relevance: 0.8 }],
  signalVersion: 'R/1.0.0',
};

export const quote: LiveQuote = {
  token: '0x00000000000000000000000000000000000000aa', companyId: 'nvda', side: 'buy',
  dex: usdc(190.4), nav: usdc(190), gap: 0.0021, referenceSource: 'nav',
  stale: false, paused: false, tokenDecimals: 18,
  amountIn: usdc(11), amountOut: 57_773_109_243_697_479n, quotedAt: '2026-12-08T14:45:00Z',
};

/** Morning run: the beat (W 0.60) and the export-limit rumour (W 0.29) disagree. */
export const morningNews: NewsScore = {
  companyId: 'nvda', runId: 'run_morning', gate: 75,
  S: (0.6 - 0.29) / 1.03, E: 1.03, D: 1 - Math.abs(0.6 - 0.29) / (0.6 + 0.29),
  clusterIds: ['beat', 'export', 'keynote'],
};

/** Afternoon event run: the export story is denied and drops out. */
export const afternoonNews: NewsScore = {
  companyId: 'nvda', runId: 'run_afternoon', gate: 75,
  S: 0.6 / 0.74, E: 0.74, D: 0,
  clusterIds: ['beat', 'keynote'],
};

export function makeInput(over: Partial<DecisionInput> = {}): DecisionInput {
  return {
    asOf: '2026-12-08T15:00:00Z',
    runId: 'run_afternoon',
    bucket: bigTech,
    allocation: bigTech.allocations[0],
    wallet: { bucketId: bigTech.id, usdcBalance: usdc(100), allowanceLeft: usdc(100), authorized: true, at: '2026-12-08T15:00:00Z' },
    news: afternoonNews,
    clusters: [],
    research,
    quote,
    spentToday: 0n,
    config: engineConfig(),
    ...over,
  };
}
