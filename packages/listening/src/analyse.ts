// I4: Alex's step in every analysis run, for one stock.
//   1. Tag, extract and rate each new item with infer()          (F5, F14)
//   2. Embed the claim sentences                                  (F7)
//   3. Place each claim in a cluster                              (F9)
//   4. Research check, six calculators, two hard rules            (I2, F10)
//   5. Write claim_clusters and one news_scores row per gate      (I6, F11)
// Idempotent: an item is analysed once per company (cluster_items), clusters are
// upserted by id, and news scores by (company, run, gate).
import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { GATES, type CheckClusterResult, type ClaimCluster, type ClaimType } from '@broke-agent/contracts';
import {
  claimClusters, clusterItems, clusterState, newsScores, rawItems, sources, type SystemDb,
} from '@broke-agent/db/pg';
import { addToCentroid, chooseCluster, CLUSTERING, clusterIdFor, type OpenCluster } from './cluster.ts';
import type { ListeningDeps } from './deps.ts';
import { newsScore, recency, type ScoredCluster } from './newsScore.ts';
import { isEstablished } from './sources.ts';
import { loadUniverse } from './universe.ts';
import { scoreCluster, type Member } from './validity.ts';

export const ANALYSE_WINDOW_HOURS = 48;
/** Items analysed per stock per run: bounds LLM spend if a feed floods. */
export const MAX_ITEMS_PER_RUN = Number(process.env.LISTENING_MAX_ITEMS_PER_RUN) || 40;

export interface AnalyseStats extends Record<string, unknown> {
  companyId: string; pending: number; clustered: number; notNews: number; offTopic: number;
  rejected: number; failed: number; budgetStopped: boolean; clustersScored: number; closed: number;
  news: { gate: number; S: number; E: number; D: number; clusters: number }[];
}

type ItemRow = typeof rawItems.$inferSelect;
type StateRow = typeof clusterState.$inferSelect;
type ClusterItemRow = typeof clusterItems.$inferInsert;

const hoursAgo = (d: Date, h: number) => new Date(d.getTime() - h * 3600_000).toISOString();

function errorKind(err: unknown): string | undefined {
  return (err as { error?: { kind?: string } })?.error?.kind;
}

export async function analyse(
  db: SystemDb, deps: ListeningDeps, companyId: string, runId: string, opts: { maxItems?: number; itemIds?: string[] } = {},
): Promise<AnalyseStats> {
  const asOf = deps.now?.() ?? new Date();
  const asOfIso = asOf.toISOString();
  const stats: AnalyseStats = {
    companyId, pending: 0, clustered: 0, notNews: 0, offTopic: 0, rejected: 0, failed: 0,
    budgetStopped: false, clustersScored: 0, closed: 0, news: [],
  };

  // 1. Items about this stock from the last 48 hours not yet analysed for it.
  const recent = await db.select().from(rawItems).where(and(
    gte(rawItems.publishedAt, hoursAgo(asOf, ANALYSE_WINDOW_HOURS)),
    lte(rawItems.publishedAt, asOfIso),
    sql`${rawItems.companyIds} @> ${JSON.stringify([companyId])}::jsonb`,
  ));
  const done = recent.length
    ? new Set((await db.select({ itemId: clusterItems.itemId }).from(clusterItems)
      .where(and(eq(clusterItems.companyId, companyId), inArray(clusterItems.itemId, recent.map((r) => r.id))))).map((r) => r.itemId))
    : new Set<string>();
  // itemIds: analyse only these (a news scenario, so its articles are not queued behind a backlog)
  const only = opts.itemIds ? new Set(opts.itemIds) : null;
  const pending = recent.filter((r) => !done.has(r.id) && (!only || only.has(r.id)))
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))
    .slice(0, opts.maxItems ?? MAX_ITEMS_PER_RUN);
  stats.pending = pending.length;

  const candidateIds = [...new Set(pending.flatMap((p) => p.companyIds))];
  const universe = candidateIds.length ? await loadUniverse(db, { ids: candidateIds }) : [];
  const byId = new Map(universe.map((c) => [c.id, c]));

  const claims: { item: ItemRow; row: ClusterItemRow }[] = [];
  const ctx = { runId, caller: 'listening' as const };
  for (const item of pending) {
    const base: ClusterItemRow = { itemId: item.id, companyId, status: 'not_news', analysedAt: asOfIso };
    try {
      const candidates = item.companyIds.map((id) => byId.get(id)).filter((c) => !!c)
        .map((c) => ({ companyId: c!.id, name: c!.name, ticker: c!.ticker }));
      const tag = await deps.infer('tag_news', { title: item.title, text: item.text, candidates }, ctx);
      if (!tag.isNews) { await db.insert(clusterItems).values(base).onConflictDoNothing(); stats.notNews++; continue; }
      if (!tag.companyIds.includes(companyId)) {
        await db.insert(clusterItems).values({ ...base, status: 'off_topic' }).onConflictDoNothing();
        stats.offTopic++;
        continue;
      }
      const claim = await deps.infer('extract_claim', { companyId, title: item.title, text: item.text }, ctx);
      const quality = await deps.infer('score_content_quality', { title: item.title, text: item.text }, ctx);
      claims.push({
        item,
        row: {
          ...base, status: 'clustered', claim: claim.claim, claimType: tag.claimType, direction: claim.direction,
          confidence: claim.confidence, quote: claim.quote, contentQuality: quality.score, injectionFlag: quality.injectionFlag,
          note: quality.reasons.join('; ') || null,
        },
      });
    } catch (err) {
      const kind = errorKind(err);
      if (kind === 'budget_exceeded') { stats.budgetStopped = true; break; }
      if (kind === 'empty_response') {
        // Every re-ask failed the schema or the quote check: keep a record and move on.
        await db.insert(clusterItems).values({ ...base, status: 'rejected', note: (err as Error).message.slice(0, 500) }).onConflictDoNothing();
        stats.rejected++;
        continue;
      }
      stats.failed++;   // left pending: the next run retries it
      console.warn(`[listening.analyse] ${companyId} ${item.id}: ${(err as Error).message}`);
    }
  }

  // 2 and 3. Embed and place each claim, oldest first.
  const open = new Map<string, OpenCluster & { dirty: boolean; isNew: boolean }>();
  for (const s of await db.select().from(clusterState).where(and(
    eq(clusterState.companyId, companyId), isNull(clusterState.closedAt),
  ))) open.set(s.clusterId, { ...s, dirty: false, isNew: false });

  if (claims.length) {
    const vectors = await deps.embed(claims.map((c) => c.row.claim!));
    claims.forEach((c, i) => {
      const embedding = vectors[i];
      const placed = chooseCluster({
        claimType: c.row.claimType as ClaimType, direction: c.row.direction as 1 | -1 | 0, embedding, publishedAt: c.item.publishedAt,
      }, [...open.values()]);
      let clusterId: string;
      if (placed) {
        clusterId = placed.clusterId;
        const s = open.get(clusterId)!;
        s.centroid = addToCentroid(s.centroid, s.n, embedding);
        s.n += 1;
        if (c.item.publishedAt > s.lastItemAt) s.lastItemAt = c.item.publishedAt;
        if (c.item.publishedAt < s.firstSeen) s.firstSeen = c.item.publishedAt;
        if (s.claimType === 'other' && c.row.claimType !== 'other') s.claimType = c.row.claimType!;
        s.dirty = true;
      } else {
        clusterId = clusterIdFor(companyId, c.item.id);
        open.set(clusterId, {
          clusterId, claimType: c.row.claimType!, direction: c.row.direction!, centroid: embedding, n: 1,
          firstSeen: c.item.publishedAt, lastItemAt: c.item.publishedAt, dirty: true, isNew: true,
        });
      }
      c.row.clusterId = clusterId;
      c.row.embedding = embedding;
    });
    for (const s of open.values()) {
      if (!s.dirty) continue;
      const values = {
        clusterId: s.clusterId, companyId, claimType: s.claimType, direction: s.direction, centroid: s.centroid, n: s.n,
        firstSeen: s.firstSeen, lastItemAt: s.lastItemAt,
      };
      await db.insert(clusterState).values(values).onConflictDoUpdate({
        target: clusterState.clusterId,
        set: { claimType: s.claimType, centroid: s.centroid, n: s.n, firstSeen: s.firstSeen, lastItemAt: s.lastItemAt },
      });
    }
    await db.insert(clusterItems).values(claims.map((c) => c.row)).onConflictDoNothing();
    stats.clustered = claims.length;
  }

  // Close clusters idle for 48 hours.
  const idleBefore = hoursAgo(asOf, CLUSTERING.closeAfterIdleHours);
  const closing = [...open.values()].filter((s) => s.lastItemAt < idleBefore).map((s) => s.clusterId);
  if (closing.length) {
    await db.update(clusterState).set({ closedAt: asOfIso }).where(inArray(clusterState.clusterId, closing));
    await db.update(claimClusters).set({ status: 'closed', updatedAt: asOfIso }).where(inArray(claimClusters.id, closing));
    for (const id of closing) open.delete(id);
    stats.closed = closing.length;
  }

  // 4. Score every open cluster for the stock: new members, prices and freshness all move.
  const states = open.size
    ? await db.select().from(clusterState).where(inArray(clusterState.clusterId, [...open.keys()]))
    : [];
  const scored = await scoreClusters(db, deps, companyId, states, asOf);
  stats.clustersScored = scored.length;

  // 5. One news score per gate.
  for (const gate of GATES) {
    const ns = newsScore(companyId, runId, gate, scored);
    await db.insert(newsScores).values({
      companyId, runId, gate, S: ns.S, E: ns.E, D: ns.D, clusterIds: ns.clusterIds, createdAt: asOfIso,
    }).onConflictDoUpdate({
      target: [newsScores.companyId, newsScores.runId, newsScores.gate],
      set: { S: ns.S, E: ns.E, D: ns.D, clusterIds: ns.clusterIds, createdAt: asOfIso },
    });
    stats.news.push({ gate, S: Math.round(ns.S * 1000) / 1000, E: ns.E, D: Math.round(ns.D * 1000) / 1000, clusters: ns.clusterIds.length });
  }
  return stats;
}

/** Research check and validity for each cluster, written to claim_clusters. Returns the inputs of the news score. */
async function scoreClusters(
  db: SystemDb, deps: ListeningDeps, companyId: string, states: StateRow[], asOf: Date,
): Promise<ScoredCluster[]> {
  if (!states.length) return [];
  const ids = states.map((s) => s.clusterId);
  const memberRows = await db.select({ ci: clusterItems, item: rawItems, src: sources })
    .from(clusterItems)
    .innerJoin(rawItems, eq(rawItems.id, clusterItems.itemId))
    .leftJoin(sources, eq(sources.id, rawItems.sourceId))
    .where(and(inArray(clusterItems.clusterId, ids), eq(clusterItems.companyId, companyId), eq(clusterItems.status, 'clustered'),
      lte(rawItems.publishedAt, asOf.toISOString())));

  interface Work {
    state: StateRow; rows: typeof memberRows; members: Member[]; claim: string; confidence: number;
    check: CheckClusterResult; primary: boolean;
  }
  const work: Work[] = [];
  for (const state of states) {
    const rows = memberRows.filter((r) => r.ci.clusterId === state.clusterId);
    if (!rows.length) continue;
    const members: Member[] = rows.map((r) => ({
      itemId: r.item.id, sourceId: r.item.sourceId, sourceName: r.src?.name ?? r.item.publisher,
      kind: (r.src?.kind ?? 'outlet') as Member['kind'], tier: r.src?.tier ?? 4, reputation: r.src?.reputation ?? 0.3,
      established: isEstablished(r.src ?? undefined, asOf), originGroupId: r.item.originGroupId,
      publishedAt: r.item.publishedAt, contentQuality: r.ci.contentQuality ?? null, injectionFlag: r.ci.injectionFlag,
    }));
    // The claim shown is the one from the most reputable, earliest source.
    const lead = [...rows].sort((a, b) => (b.src?.reputation ?? 0) - (a.src?.reputation ?? 0) || a.item.publishedAt.localeCompare(b.item.publishedAt))[0];
    const confidence = rows.reduce((s, r) => s + (r.ci.confidence ?? 0), 0) / rows.length;
    let check: CheckClusterResult;
    try {
      check = await deps.checkCluster({
        companyId, claimType: state.claimType as ClaimType, firstSeen: state.firstSeen, claim: lead.ci.claim!,
        clusterId: state.clusterId, direction: state.direction as 1 | -1 | 0, asOf: asOf.toISOString(),
      });
    } catch (err) {
      check = { primaryMatch: 0, marketConfirmation: 0.5, relevance: 0.5, reasons: [`research check failed: ${(err as Error).message}`] };
    }
    const primary = check.primaryMatch >= 1 || members.some((m) => m.kind === 'filing' || m.kind === 'press');
    work.push({ state, rows, members, claim: lead.ci.claim!, confidence, check, primary });
  }

  // Hard rule 2: a claim a primary source contradicts (same type, opposite direction) is capped,
  // and its sources take a miss, once.
  const contradictedBy = new Map<string, string>();
  for (const w of work) {
    if (w.primary || w.state.direction === 0) continue;
    const winner = work.find((o) => o.primary && o.state.direction === -w.state.direction && o.state.claimType === w.state.claimType);
    if (winner) contradictedBy.set(w.state.clusterId, winner.check.primaryUrl ?? winner.members.find((m) => m.kind !== 'social')?.sourceName ?? 'primary source');
  }
  for (const [clusterId] of contradictedBy) {
    const w = work.find((x) => x.state.clusterId === clusterId)!;
    if (w.state.contradictedAt) continue;
    const loserSources = [...new Set(w.members.map((m) => m.sourceId))];
    await db.update(sources).set({ misses: sql`${sources.misses} + 1` }).where(inArray(sources.id, loserSources));
    await db.update(clusterState).set({ contradictedAt: asOf.toISOString() }).where(eq(clusterState.clusterId, clusterId));
  }

  const out: ScoredCluster[] = [];
  for (const w of work) {
    const result = scoreCluster({
      members: w.members, firstSeen: w.state.firstSeen, check: w.check, asOf, contradictedBy: contradictedBy.get(w.state.clusterId),
    });
    // Hard-rule notes go on the factor they override, so every factor keeps one reason.
    const factors = result.factors.map((f) => {
      const notes = result.rules.filter((r) => (f.key === 'corroboration' && r.startsWith('social')) || (f.key === 'primary_source' && r.startsWith('contradicted')));
      return notes.length ? { ...f, reason: `${f.reason}. Hard rule: ${notes.join('; ')}` } : f;
    });
    const clusterSources: ClaimCluster['sources'] = [...w.rows]
      .sort((a, b) => (a.src?.tier ?? 4) - (b.src?.tier ?? 4) || a.item.publishedAt.localeCompare(b.item.publishedAt))
      .slice(0, 50)
      .map((r) => ({ publisher: r.src?.name ?? r.item.publisher, url: r.item.url, tier: r.src?.tier ?? 4, publishedAt: r.item.publishedAt, originGroupId: r.item.originGroupId }));
    const row = {
      id: w.state.clusterId, companyId, claim: w.claim, claimType: w.state.claimType, direction: w.state.direction,
      confidence: Math.round(w.confidence * 1000) / 1000, sources: clusterSources,
      primaryMatch: w.check.primaryMatch, marketConfirmation: w.check.marketConfirmation, relevance: w.check.relevance,
      factors, validity: result.validity, firstSeen: w.state.firstSeen, updatedAt: asOf.toISOString(), status: 'published',
    };
    await db.insert(claimClusters).values(row).onConflictDoUpdate({ target: claimClusters.id, set: { ...row, id: undefined } });
    out.push({
      id: w.state.clusterId, direction: w.state.direction as 1 | -1 | 0, confidence: w.confidence,
      relevance: w.check.relevance, validity: result.validity, recency: recency(w.state.lastItemAt, asOf),
    });
  }
  return out;
}

/** news.run: analyse every tradable stock. */
export async function analyseAll(db: SystemDb, deps: ListeningDeps, runId: string): Promise<{ companies: number; results: AnalyseStats[]; errors: string[] }> {
  const universe = await loadUniverse(db);
  const results: AnalyseStats[] = [];
  const errors: string[] = [];
  for (const c of universe) {
    try { results.push(await analyse(db, deps, c.id, runId)); } catch (err) { errors.push(`${c.id}: ${(err as Error).message}`); }
  }
  return { companies: universe.length, results, errors };
}
