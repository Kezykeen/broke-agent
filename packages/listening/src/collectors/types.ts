import type { RawItem } from '@broke-agent/contracts';

/** F1: one interface for every source. Add a source = one file + one line in registry.ts. */
export interface Collector {
  id: string;                         // 'finnhub' | 'sec_8k' | 'neynar' | ...
  intervalMinutes: number;            // 10 for all three P0 collectors
  /** Fetch items newer than the stored cursor; return them and the next cursor. */
  collect(cursor: string | null, ctx: { runId: string; companyTickers: string[] }):
    Promise<{ items: Omit<RawItem, 'id' | 'canonicalUrl' | 'contentHash' | 'companyIds' | 'originGroupId'>[]; cursor: string | null }>;
}
