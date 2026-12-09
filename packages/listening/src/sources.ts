// F13: source reputation. A hand-written seed list (sources.seed.json) gives each
// outlet, press wire and account a tier; anything else is added as unknown the
// first time it is seen. Accounts and domains first seen in the last 30 days do
// not count toward corroboration.
import { readFileSync } from 'node:fs';
import { inArray, sql } from 'drizzle-orm';
import { sources, type SystemDb } from '@broke-agent/db/pg';
import { hostOf } from './canonical.ts';

export type SourceKind = 'filing' | 'press' | 'outlet' | 'social';
export interface SeedSource { id: string; kind: SourceKind; name: string; tier: number; aliases: string[] }
export type SourceRow = typeof sources.$inferSelect;

/** Reputation by tier: primary, major wire, established, minor, unknown. */
export const TIER_REPUTATION = [1.0, 0.9, 0.75, 0.5, 0.3] as const;
export const UNKNOWN_SOCIAL_REPUTATION = 0.2;
export const NEW_SOURCE_DAYS = 30;
/** Seeded sources count as long established. */
const SEEDED_FIRST_SEEN = '2000-01-01T00:00:00.000Z';

export const SEED: SeedSource[] = (JSON.parse(readFileSync(new URL('./sources.seed.json', import.meta.url), 'utf8')) as { sources: SeedSource[] }).sources;

const byAlias = new Map<string, SeedSource>();
const byId = new Map<string, SeedSource>();
for (const s of SEED) {
  byId.set(s.id, s);
  for (const a of [s.name, ...s.aliases]) byAlias.set(a.toLowerCase().trim(), s);
}

export function reputationFor(tier: number, kind: SourceKind): number {
  if (kind === 'social' && tier >= 4) return UNKNOWN_SOCIAL_REPUTATION;
  return TIER_REPUTATION[Math.max(0, Math.min(4, tier))];
}

/** Hosts that only redirect to the real article, so the publisher name decides. */
const AGGREGATOR_HOSTS = new Set(['finnhub.io', 'news.google.com', 'flipboard.com']);

/**
 * Which source an item comes from. Filings are sec.gov, casts are farcaster:<handle>;
 * an article is its host, unless the host is an aggregator redirect, in which case the
 * publisher's name is looked up in the seed list.
 */
export function resolveSourceId(item: { collector: string; url: string; publisher: string }): string {
  if (item.collector === 'sec_8k') return 'sec.gov';
  if (item.collector === 'neynar') return `farcaster:${item.publisher.replace(/^@/, '').toLowerCase()}`;
  const host = hostOf(item.url);
  const named = byAlias.get(item.publisher.toLowerCase().trim());
  if (!host || AGGREGATOR_HOSTS.has(host)) {
    if (named) return named.id;
    if (!host) return `publisher:${item.publisher.toLowerCase().trim()}`;
  }
  for (let h = host; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) if (byId.has(h)) return h;
  return host;
}

export function kindOfSourceId(id: string): SourceKind {
  if (id === 'sec.gov') return 'filing';
  if (id.startsWith('farcaster:')) return 'social';
  return byId.get(id)?.kind ?? 'outlet';
}

/** Insert or refresh the seed list. Safe to run on every start. */
export async function seedSources(db: SystemDb): Promise<number> {
  const rows = SEED.map((s) => ({
    id: s.id, kind: s.kind, name: s.name, tier: s.tier, reputation: reputationFor(s.tier, s.kind),
    seeded: true, firstSeenAt: SEEDED_FIRST_SEEN, hits: 0, misses: 0,
  }));
  await db.insert(sources).values(rows).onConflictDoUpdate({
    target: sources.id,
    set: { kind: sql`excluded.kind`, name: sql`excluded.name`, tier: sql`excluded.tier`, reputation: sql`excluded.reputation`, seeded: sql`true` },
  });
  return rows.length;
}

/** Make sure every source id has a row; unknown ones start at tier 4, first seen now. */
export async function ensureSources(db: SystemDb, items: { sourceId: string; publisher: string }[], now: Date): Promise<void> {
  const seen = new Map<string, string>();
  for (const i of items) if (!seen.has(i.sourceId)) seen.set(i.sourceId, i.publisher);
  if (!seen.size) return;
  await db.insert(sources).values([...seen].map(([id, publisher]) => {
    const seed = byId.get(id);
    const kind = seed?.kind ?? kindOfSourceId(id);
    const tier = seed?.tier ?? 4;
    return {
      id, kind, name: seed?.name ?? publisher, tier, reputation: reputationFor(tier, kind),
      seeded: !!seed, firstSeenAt: seed ? SEEDED_FIRST_SEEN : now.toISOString(), hits: 0, misses: 0,
    };
  })).onConflictDoNothing();
}

export async function loadSources(db: SystemDb, ids: string[]): Promise<Map<string, SourceRow>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db.select().from(sources).where(inArray(sources.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/** A source counts toward corroboration only once it has existed for 30 days (or is seeded). */
export function isEstablished(s: Pick<SourceRow, 'seeded' | 'firstSeenAt'> | undefined, asOf: Date): boolean {
  if (!s) return false;
  if (s.seeded) return true;
  return asOf.getTime() - Date.parse(s.firstSeenAt) >= NEW_SOURCE_DAYS * 86_400_000;
}
