// Contracts owned by PeeKay (wallet, app, execution). I8, I9, I11, I14, I15.
import type { MicroUsdc } from './common.ts';

export interface Bucket {
  id: string; userId: string; name: string; usdcTotal: MicroUsdc;
  risk: 'conservative' | 'balanced' | 'aggressive';
  automation: 'advisor' | 'copilot' | 'autopilot';
  allocations: { companyId: string; pct: number; cashLeft: MicroUsdc; tokenHeld: bigint }[]; // pct totals 100
  permission: { usdcCap: MicroUsdc; periodDays: number; expires: string; hash: string; tokenPermissions: string[] };
  status: 'active' | 'paused' | 'closed';
}

export interface Trade {
  id: string; intentKey?: string; userAction?: 'sell'; bucketId: string; companyId: string;
  txHash: string; userOpHash: string; amountIn: bigint; amountOut: bigint;
  price: number; fees: { gasSponsored: boolean; slippageBps: number };
  /** When the fill was recorded (ISO). Older trades have none. */
  at?: string;
}

export interface Withdrawal { bucketId: string; kind: 'sell' | 'shrink' | 'close'; amount: MicroUsdc; txHash?: string }

export interface WalletSnapshot { bucketId: string; usdcBalance: MicroUsdc; allowanceLeft: MicroUsdc; authorized: boolean; at: string }

export interface X402Receipt { id: string; runId: string; intentKey?: string; payer: string; url: string; amount: MicroUsdc; txHash: string; purpose: 'listening' | 'research' }

/** I8 */
export type PaidFetch = (url: string, opts: { maxPrice: MicroUsdc; purpose: X402Receipt['purpose']; runId: string })
  => Promise<{ response: Response; receipt?: X402Receipt }>;

/** I9: data budget is PeeKay's; Alex keeps a separate LLM budget. */
export interface Budget { remaining(kind: 'data'): Promise<MicroUsdc> }
