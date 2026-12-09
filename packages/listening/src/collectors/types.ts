import type { PaidFetch } from '@broke-agent/contracts';
import type { UniverseCompany } from '../universe.ts';

/** What a collector returns for one item, before canonicalisation, dedupe and filtering. */
export interface CollectedItem {
  externalId: string;        // id at the source, stable across runs
  url: string;
  publisher: string;         // outlet name, '@handle' for casts, 'SEC EDGAR' for filings
  title: string;
  text: string;              // body or summary; HTML is extracted before it gets here
  publishedAt: string;       // ISO UTC
}

export interface CollectorContext {
  runId: string;
  companies: UniverseCompany[];
  now: Date;
  env: Record<string, string | undefined>;
  fetchFn: typeof fetch;
  /** PeeKay's x402 fetch (I8) for paid feeds; free feeds use fetchFn. */
  paidFetch?: PaidFetch;
}

/** F1: one interface for every source. Add a source = one file + one line in registry.ts. */
export interface Collector {
  id: string;                         // 'finnhub' | 'sec_8k' | 'neynar'
  intervalMinutes: number;
  /** Env vars it needs; a collector whose keys are missing is skipped, not failed. */
  requires: string[];
  /** Fetch items newer than the stored cursor; return them and the next cursor. */
  collect(cursor: string | null, ctx: CollectorContext): Promise<{ items: CollectedItem[]; cursor: string | null }>;
}

/** Cursors are small JSON maps, e.g. { "NVDA": 1733700000 }. */
export function readCursor<T extends Record<string, unknown>>(cursor: string | null): Partial<T> {
  if (!cursor) return {};
  try { return JSON.parse(cursor) as Partial<T>; } catch { return {}; }
}

export async function getJson<T>(fetchFn: typeof fetch, url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetchFn(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}${new URL(url).pathname}`);
  return (await res.json()) as T;
}
