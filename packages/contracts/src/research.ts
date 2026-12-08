// Contracts owned by Precious (market data, research, decisions). I3, I12, I13, I16.
//
// Units, used everywhere below:
//   - Money is bigint micro-USDC (6 decimals): $1 = 1_000_000n.
//   - Token amounts are bigint in the token's smallest unit.
//   - Token multipliers are WAD bigint (18 decimals): 1.0 = 10n ** 18n.
//   - Scores (R, S, F, ...) and ratios (gap, pct) are plain numbers.
//   - Times are ISO 8601 strings in UTC.
import type { ClaimType, Gate, MicroUsdc } from './common.ts';
import type { ClaimCluster, NewsScore } from './listening.ts';
import type { Bucket, WalletSnapshot } from './wallet.ts';

// ---------------------------------------------------------------------------
// Research signal (written nightly by research.compute)
// ---------------------------------------------------------------------------

export interface ResearchMetrics {
  ma50: number; ma200: number;          // 50- and 200-day moving averages of the close
  ret12m: number;                       // 12-month return, 0.15 = +15%
  vol30: number; vol90: number;         // annualised volatility over 30 and 90 days
  drawdown: number;                     // fall from the 1-year high, 0 to 1
  beta: number;                         // vs the market index, from regr_slope
}

/** I12: one row per company per day. R is the price-only view, -1 to +1. */
export interface ResearchSignal {
  companyId: string; date: string; R: number;
  metrics: ResearchMetrics;
  eventSensitivity: { claimType: ClaimType; relevance: number }[];
  signalVersion: string;                // bump when the R formula changes
}

// ---------------------------------------------------------------------------
// Live quotes (the 15-minute price watch, and getQuote() just before a swap)
// ---------------------------------------------------------------------------

/**
 * I13: the one live price type in the system. Research is the only source of
 * live prices; the executor and guardrails read these, never Yahoo directly.
 */
export interface LiveQuote {
  token: string;                        // token contract address on Base
  companyId: string;
  side: 'buy' | 'sell';
  dex: MicroUsdc;                       // DEX price per whole token: what we would pay
  nav?: MicroUsdc;                      // Chainlink NAV per whole token: what it should be worth
  gap: number;                          // (dex - reference) / reference, 0.01 = 1%
  referenceSource: 'nav' | 'offchain';  // 'offchain' for tokens with no NAV feed
  stale: boolean;                       // reference too old, or no DEX price: do not trade
  staleReason?: string;                 // why stale is true, for the decision log
  paused: boolean;                      // token has paused features
  tokenDecimals: number;                // to turn amounts in token units into whole tokens
  amountIn: bigint;                     // micro-USDC for a buy, token units for a sell
  amountOut: bigint;                    // expected out: token units for a buy, micro-USDC for a sell
  quotedAt: string;
}

/** I13: called by PeeKay's executor just before a swap, and by the guardrails. */
export type GetQuote = (token: string, side: 'buy' | 'sell', amount: bigint) => Promise<LiveQuote>;

/** The only place multiplier maths happens: token price to underlying share price. */
export type ToSharePrice = (tokenPrice: MicroUsdc, multiplierWad: bigint) => MicroUsdc;

/** I3: from the 15-minute watcher to Alex's trigger rules. */
export interface PriceMove { companyId: string; pctMove: number; at: string }

// ---------------------------------------------------------------------------
// Engine config (versioned; every decision records which version it used)
// ---------------------------------------------------------------------------

export type Risk = Bucket['risk'];

export interface RiskSettings {
  gate: Gate;                           // validity gate: 85 conservative, 75 balanced, 65 aggressive
  newsWeight: number;                   // a in F = a*S + (1-a)*R: 0.3, 0.5, 0.7
  minTradePct: number;                  // buy size at the dead-zone edge, share of the stock's cash left
  maxTradePct: number;                  // buy size at F = +/-1
}

export interface EngineConfig {
  engineVersion: string;
  risk: Record<Risk, RiskSettings>;
  deadZone: number;                     // hold while |F| <= this (0.3)
  minEvidence: number;                  // hold while E < this (0.3)
  maxDisagreement: number;              // hold and flag while D > this (0.6)
  minFChange: number;                   // act again only if F moved this much since the last action (0.15)
  quietDayResearchOnly: boolean;        // E = 0 (no news at all): true uses F = R, false holds
  targetVol: number;                    // buys shrink by targetVol / vol30 when the stock is jumpier than this
  guardrails: {
    minTradeUsdc: MicroUsdc;            // smaller trades are not worth the fees: hold
    maxGap: number;                     // largest DEX vs reference gap we trade at, 0.02 = 2%
    maxGapOffchain: number;             // wider cap for tokens priced off-chain
    maxQuoteAgeSec: number;             // older quotes count as stale
    dailyCapPct: number;                // most a bucket may spend in a day, share of usdcTotal
  };
}

export type EngineConfigFn = () => EngineConfig;

// ---------------------------------------------------------------------------
// The decision engine: decide()
// ---------------------------------------------------------------------------

/**
 * I16: everything decide() reads, as a frozen snapshot built from tables.
 * decide() does no I/O, so the same input always gives the same output.
 * No field may come from a row dated after asOf.
 */
export interface DecisionInput {
  asOf: string;
  runId: string;
  bucket: Bucket;                                    // from PeeKay
  allocation: Bucket['allocations'][number];         // this stock's slice of the bucket
  wallet: WalletSnapshot;                            // PeeKay's walletState()
  news: NewsScore;                                   // from Alex, at this bucket's gate
  clusters: ClaimCluster[];                          // the clusters behind news, for the trace
  research: ResearchSignal;                          // nightly R and metrics
  quote: LiveQuote;                                  // latest price watch row
  lastAction?: {                                     // no repeat trades on old news
    action: 'buy' | 'sell'; F: number; at: string;
    reArmed: boolean;                                // F has been back inside the dead zone since then
  };
  spentToday: MicroUsdc;                             // this bucket, today
  config: EngineConfig;
}

/** One line of the decision's working, shown in the decision log. */
export interface TraceStep {
  step: string;                                      // e.g. 'evidence', 'dead_zone', 'guardrail:max_gap'
  passed: boolean;
  detail: string;                                    // plain-language, e.g. 'E = 1.03, needs 0.3'
  values?: Record<string, number | string>;
}

export interface DecisionOutput {
  score: StockScore;                                 // always written, holds included
  intent?: OrderIntent;                              // only for a buy or sell
  trace: TraceStep[];
}

export type Decide = (input: DecisionInput) => DecisionOutput;

// ---------------------------------------------------------------------------
// Rows the decision engine writes
// ---------------------------------------------------------------------------

/** One per bucket, stock and run. Holds live here and nowhere else. */
export interface StockScore {
  id: string; companyId: string; runId: string; gate: Gate;
  bucketId?: string;                                 // set by decide(); news-only scores leave it out
  S: number; E: number; D: number; R: number; F: number;
  clusterIds: string[];
}

export type IntentState = 'created' | 'submitting' | 'submitted' | 'confirmed' | 'failed' | 'rejected' | 'expired';

/**
 * One buy or sell for one bucket and stock.
 * key = sha256(canonicalize({ bucketId, companyId, runDate, engineVersion })),
 * so re-running a day never creates a second intent.
 */
export interface OrderIntent {
  key: string;
  bucketId: string; companyId: string; action: 'buy' | 'sell' | 'hold'; // decide() never emits 'hold'
  usdcAmount?: MicroUsdc; tokenAmount?: bigint; route: 'suggest' | 'execute';
  stockScoreId: string; inputs: string; trace: string[];            // inputs = RFC 8785 JSON snapshot
  inputsHash?: string;                                              // sha256 of inputs
  reason?: string;                                                  // plain-language, from explain_decision
  state: IntentState;
  engineVersion: string;
}
