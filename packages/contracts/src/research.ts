// Contracts owned by Precious (market data, research, decisions). I3, I12, I13, I16.
import type { ClaimType, Gate, MicroUsdc } from './common.ts';
import type { Bucket, WalletSnapshot } from './wallet.ts';

export interface ResearchSignal {
  companyId: string; date: string; R: number;                       // -1 to +1
  metrics: { ma50: number; ma200: number; ret12m: number; vol30: number; vol90: number; drawdown: number; beta: number };
  eventSensitivity: { claimType: ClaimType; relevance: number }[];
  signalVersion: string;
}

export interface LiveQuote { token: string; dexPrice: number; nav?: number; gap: number; stale: boolean; reference: 'nav' | 'offchain'; at: string }

/** I3: from the 15-minute watcher to Alex's trigger rules. */
export interface PriceMove { companyId: string; pctMove: number; at: string }

export interface StockScore { id: string; companyId: string; runId: string; gate: Gate; S: number; E: number; D: number; R: number; F: number; clusterIds: string[] }

export type IntentState = 'created' | 'submitting' | 'submitted' | 'confirmed' | 'failed' | 'rejected' | 'expired';

export interface OrderIntent {
  key: string;                                                      // hash of canonical inputs, unique
  bucketId: string; companyId: string; action: 'buy' | 'sell' | 'hold';
  usdcAmount?: MicroUsdc; tokenAmount?: bigint; route: 'suggest' | 'execute';
  stockScoreId: string; inputs: string; trace: string[];            // inputs = RFC 8785 JSON snapshot
  state: IntentState;
  engineVersion: string;
}

export interface DecisionInput { bucket: Bucket; score: StockScore; quote: LiveQuote; wallet: WalletSnapshot; lastAction?: { action: string; F: number; at: string } }
