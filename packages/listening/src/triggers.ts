// F12: what starts an event run for one stock between daily sweeps.
//   trusted_source  a new item from a tier 0 or 1 source (an 8-K, a company press wire, Reuters...)
//   multi_origin    3 or more distinct origins about the stock within an hour
//   price_move      Precious's 15-minute watch saw a move over 2% (I3)
// At most 5 event runs per stock per day; the scheduler enforces it when it enqueues.
import { gte } from 'drizzle-orm';
import type { PriceMove, TriggerEvent } from '@broke-agent/contracts';
import { rawItems, type SystemDb } from '@broke-agent/db/pg';
import type { SourceRow } from './sources.ts';

export const MAX_EVENT_RUNS_PER_STOCK_PER_DAY = 5;
export const PRICE_MOVE_TRIGGER_PCT = 2;
export const TRUSTED_MAX_TIER = 1;
export const MULTI_ORIGIN = { origins: 3, windowMinutes: 60 } as const;
/** Old items arriving late (a backfill, a slow feed) do not start event runs. */
export const TRIGGER_MAX_ITEM_AGE_HOURS = 2;

export function fromPriceMove(move: PriceMove): TriggerEvent | null {
  if (Math.abs(move.pctMove) <= PRICE_MOVE_TRIGGER_PCT) return null;
  return { companyId: move.companyId, reason: 'price_move', itemIds: [], at: move.at };
}

/** The id that makes a trigger's event run unique: event:{companyId}:{triggerId}. */
export function triggerId(t: TriggerEvent): string {
  if (t.reason === 'trusted_source') return `src-${t.itemIds[0]}`;
  if (t.reason === 'multi_origin') return `orig-${t.at.slice(0, 13)}`;   // one per stock per hour
  return `px-${t.at.slice(0, 16)}`;
}

interface ItemLike { id: string; sourceId: string; companyIds: string[]; originGroupId: string; publishedAt: string }

/** Pure part: triggers from new items, given the recent items (new ones included). */
export function triggersFor(
  fresh: ItemLike[], recent: ItemLike[], sources: Map<string, Pick<SourceRow, 'tier'>>, now: Date,
): TriggerEvent[] {
  const out = new Map<string, TriggerEvent>();
  const minAt = now.getTime() - TRIGGER_MAX_ITEM_AGE_HOURS * 3600_000;
  for (const it of fresh) {
    if (Date.parse(it.publishedAt) < minAt) continue;
    const tier = sources.get(it.sourceId)?.tier ?? 4;
    if (tier > TRUSTED_MAX_TIER) continue;
    for (const companyId of it.companyIds) {
      if (!out.has(companyId)) out.set(companyId, { companyId, reason: 'trusted_source', itemIds: [it.id], at: now.toISOString() });
    }
  }
  const windowStart = now.getTime() - MULTI_ORIGIN.windowMinutes * 60_000;
  const freshCompanies = new Set(fresh.filter((i) => Date.parse(i.publishedAt) >= windowStart).flatMap((i) => i.companyIds));
  for (const companyId of freshCompanies) {
    if (out.has(companyId)) continue;
    const inWindow = recent.filter((i) => i.companyIds.includes(companyId) && Date.parse(i.publishedAt) >= windowStart);
    const origins = new Set(inWindow.map((i) => i.originGroupId));
    if (origins.size >= MULTI_ORIGIN.origins) {
      out.set(companyId, { companyId, reason: 'multi_origin', itemIds: inWindow.map((i) => i.id), at: now.toISOString() });
    }
  }
  return [...out.values()];
}

export async function evaluateTriggers(
  db: SystemDb, fresh: ItemLike[], sources: Map<string, Pick<SourceRow, 'tier'>>, now: Date,
): Promise<TriggerEvent[]> {
  if (!fresh.length) return [];
  const since = new Date(now.getTime() - MULTI_ORIGIN.windowMinutes * 60_000).toISOString();
  const recent = await db.select({
    id: rawItems.id, sourceId: rawItems.sourceId, companyIds: rawItems.companyIds,
    originGroupId: rawItems.originGroupId, publishedAt: rawItems.publishedAt,
  }).from(rawItems).where(gte(rawItems.publishedAt, since));
  return triggersFor(fresh, recent, sources, now);
}
