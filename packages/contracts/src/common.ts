/** Money is always bigint micro-USDC (6 decimals). Token multipliers are WAD bigint. */
export type MicroUsdc = bigint;

export type ClaimType =
  | 'earnings' | 'product' | 'deal' | 'legal_regulatory' | 'leadership'
  | 'capital' | 'analyst' | 'macro_sector' | 'other';

/** Gate levels for the news score: only clusters with validity at or above the gate count. */
export type Gate = 65 | 75 | 85;
export const GATES: readonly Gate[] = [65, 75, 85];

/** I1: universe row, owned by Precious (companies table). */
export interface Company {
  id: string;
  ticker: string;
  isin: string;
  name: string;
  aliases: string[];
  tokenAddress: string;
  status: 'tradable' | 'watch_only' | 'not_listed';
}
