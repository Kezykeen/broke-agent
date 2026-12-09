// news.collect (every 10 minutes, no LLM): poll each collector from its cursor,
// canonicalise, drop exact duplicates, keep only items naming a tracked company,
// fingerprint the origin, store raw_items, then evaluate the trigger rules.
import { createHash } from 'node:crypto';
import { eq, gte } from 'drizzle-orm';
import type { TriggerEvent } from '@broke-agent/contracts';
import { collectorCursors, rawItems, type SystemDb } from '@broke-agent/db/pg';
import { canonicalUrl, contentHash, foldText } from './canonical.ts';
import { collectors as defaultCollectors } from './collectors/registry.ts';
import type { CollectedItem, Collector, CollectorContext } from './collectors/types.ts';
import type { ListeningDeps } from './deps.ts';
import { buildMatcher } from './mentions.ts';
import { assignOrigin, minhash } from './origin.ts';
import { ensureSources, loadSources, resolveSourceId } from './sources.ts';
import { evaluateTriggers } from './triggers.ts';
import { loadUniverse, matcherOptions, type UniverseCompany } from './universe.ts';

export type RawItemRow = typeof rawItems.$inferSelect;

export interface CollectStats extends Record<string, unknown> {
  fetched: number; stored: number; duplicates: number; offTopic: number;
  skippedCollectors: string[]; failedCollectors: string[];
  triggers: TriggerEvent[];
}

const ORIGIN_WINDOW_HOURS = 48;

export const itemIdFor = (collector: string, externalId: string) =>
  `it_${createHash('sha256').update(`${collector}\u0000${externalId}`).digest('hex').slice(0, 24)}`;

/** Turn collected items into rows: canonical URL and text, hash, companies, source. Pure. */
export function prepareItems(
  collector: string, items: CollectedItem[], universe: UniverseCompany[], fetchedAt: string,
): { rows: Omit<RawItemRow, 'originGroupId' | 'minhash'>[]; offTopic: number } {
  const match = buildMatcher(universe, matcherOptions(universe));
  const rows: Omit<RawItemRow, 'originGroupId' | 'minhash'>[] = [];
  let offTopic = 0;
  for (const it of items) {
    let url: string;
    try { url = canonicalUrl(it.url); } catch { continue; }
    const title = foldText(it.title);
    const text = foldText(it.text);
    const companyIds = match(`${title}\n${text}`).map((m) => m.companyId);
    if (!companyIds.length) { offTopic++; continue; }
    rows.push({
      id: itemIdFor(collector, it.externalId), collector, externalId: it.externalId,
      sourceId: resolveSourceId({ collector, url: it.url, publisher: it.publisher }),
      url: it.url, canonicalUrl: url, publisher: it.publisher, title, text,
      contentHash: contentHash(`${title}\n${text}`), companyIds,
      publishedAt: new Date(it.publishedAt).toISOString(), fetchedAt,
    });
  }
  return { rows, offTopic };
}

export async function collectNews(db: SystemDb, deps: ListeningDeps, opts: { runId: string; collectors?: Collector[] }): Promise<CollectStats> {
  const now = deps.now?.() ?? new Date();
  const env = deps.env ?? process.env;
  const universe = await loadUniverse(db);
  const stats: CollectStats = { fetched: 0, stored: 0, duplicates: 0, offTopic: 0, skippedCollectors: [], failedCollectors: [], triggers: [] };
  if (!universe.length) return stats;

  const ctx: CollectorContext = { runId: opts.runId, companies: universe, now, env, fetchFn: deps.fetchFn ?? fetch, paidFetch: deps.paidFetch };
  const since = new Date(now.getTime() - ORIGIN_WINDOW_HOURS * 3600_000).toISOString();
  const earlier = (await db.select({ originGroupId: rawItems.originGroupId, minhash: rawItems.minhash })
    .from(rawItems).where(gte(rawItems.publishedAt, since)))
    .filter((r) => r.minhash).map((r) => ({ originGroupId: r.originGroupId, sig: r.minhash! }));
  const stored: RawItemRow[] = [];

  for (const c of opts.collectors ?? defaultCollectors) {
    if (c.requires.some((k) => !env[k]?.trim())) { stats.skippedCollectors.push(c.id); continue; }
    const [cur] = await db.select().from(collectorCursors).where(eq(collectorCursors.collector, c.id));
    let result: Awaited<ReturnType<Collector['collect']>>;
    try { result = await c.collect(cur?.cursor ?? null, ctx); } catch (err) {
      console.warn(`[news.collect] ${c.id} failed: ${(err as Error).message}`);
      stats.failedCollectors.push(c.id);
      continue;
    }
    stats.fetched += result.items.length;
    const { rows, offTopic } = prepareItems(c.id, result.items, universe, now.toISOString());
    stats.offTopic += offTopic;
    await ensureSources(db, rows, now);
    for (const row of rows) {
      const sig = minhash(`${row.title}\n${row.text}`);
      const originGroupId = assignOrigin({ id: row.id, sig }, earlier);
      const inserted = await db.insert(rawItems).values({ ...row, minhash: sig, originGroupId }).onConflictDoNothing().returning();
      if (!inserted.length) { stats.duplicates++; continue; }
      earlier.push({ originGroupId, sig });
      stored.push(inserted[0]);
    }
    await db.insert(collectorCursors).values({ collector: c.id, cursor: result.cursor, updatedAt: now.toISOString() })
      .onConflictDoUpdate({ target: collectorCursors.collector, set: { cursor: result.cursor, updatedAt: now.toISOString() } });
  }
  stats.stored = stored.length;
  const sourceMap = await loadSources(db, stored.map((s) => s.sourceId));
  stats.triggers = await evaluateTriggers(db, stored, sourceMap, now);
  return stats;
}
