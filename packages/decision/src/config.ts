// engineConfig(): every threshold the decision engine uses, in one versioned place.
// Browser-safe (no Node imports), so the app can import '@broke-agent/decision/config'.
//
// Values from the System Map are marked [map]. The rest are starting values,
// marked [start], to tune once the backtest runs. Change any value: bump ENGINE_VERSION.
import type { EngineConfig } from '@broke-agent/contracts';

export const ENGINE_VERSION = 'decide/1.0.0';

const CONFIG: EngineConfig = {
  engineVersion: ENGINE_VERSION,
  risk: {
    //                gate [map]  news weight a [map]  size at the line / at F = 1
    conservative: { gate: 85, newsWeight: 0.3, minTradePct: 0.05, maxTradePct: 0.25 }, // sizes [start]
    balanced:     { gate: 75, newsWeight: 0.5, minTradePct: 0.10, maxTradePct: 0.50 }, // sizes [map]
    aggressive:   { gate: 65, newsWeight: 0.7, minTradePct: 0.15, maxTradePct: 0.75 }, // sizes [start]
  },
  deadZone: 0.3,               // [map]
  minEvidence: 0.3,            // [map]
  maxDisagreement: 0.6,        // [map]
  minFChange: 0.15,            // [map]
  quietDayResearchOnly: false, // [start] the map's Detail B holds when E < 0.3; Q1 hints F = R on quiet days
  targetVol: 0.6,              // [start] 60% annualised: buys shrink only for very jumpy stocks
  guardrails: {
    minTradeUsdc: 1_000_000n,  // [start] $1
    maxGap: 0.02,              // [start] 2% DEX vs NAV
    maxGapOffchain: 0.04,      // [start] wider for tokens without a NAV feed
    maxQuoteAgeSec: 1800,      // [start] two missed 15-minute watch slots
    dailyCapPct: 0.25,         // [start] a bucket spends at most 25% of its total in a day
  },
};

export function engineConfig(): EngineConfig {
  return structuredClone(CONFIG);
}
