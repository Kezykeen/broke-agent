// decisions.run: for every active bucket and stock (or one stock, for an event
// run), build a frozen DecisionInput from the tables, call decide(), and write
// the results:
//   stock_scores   one row per bucket and stock, holds included, with the trace
//   order_intents  buys and sells only; the unique key makes re-runs harmless
// Autopilot intents that were newly written are handed to trades.execute.
//
// No look-ahead: every read is limited to rows dated before asOf
//   - research_signals: date strictly before asOf's day (tonight's row is not ready yet)
//   - news_scores, token_marks, order_intents: created at or before asOf
import { and, desc, eq, gte, inArray, lt, lte, ne, notInArray, sql, sum } from 'drizzle-orm';
import type {
  Bucket, ClaimCluster, DecisionInput, Infer, LiveQuote, NewsScore, WalletSnapshot,
} from '@broke-agent/contracts';
import { decide, engineConfig, explainDecision } from '@broke-agent/decision';
import {
  bucketAllocations, buckets, claimClusters, newsScores, orderIntents, researchSignals,
  stockScores, tokenMarks, tokens, type SystemDb,
} from '@broke-agent/db/pg';
import { SIGNAL_VERSION } from '@broke-agent/research';

export const NEWS_MAX_AGE_HOURS = 36; // an older news score counts as "no news today"
const DEAD_STATES = ['failed', 'rejected', 'expired'];

/** A suggestion nobody has approved yet: not a trade, so a newer decision may replace it. */
const pendingSuggestion = and(eq(orderIntents.state, 'created'), eq(orderIntents.route, 'suggest'));

export interface DecisionsDeps {
  /** PeeKay's walletState(): balance, allowance left and whether the permission is valid. */
  walletState: (bucket: Bucket, ctx: { db: SystemDb; asOf: Date }) => Promise<WalletSnapshot>;
  /** Hand an Autopilot intent to PeeKay's trades.execute. */
  enqueueTrade?: (intentKey: string) => Promise<void>;
  /** Alex's inference service, for the plain-language reason. Optional. */
  infer?: Infer;
}

export interface DecisionsStats extends Record<string, unknown> {
  runId: string; asOf: string; decisions: number; holds: number; intents: number;
  duplicates: number; skipped: { bucketId: string; companyId: string; why: string }[];
}

type BucketRow = typeof buckets.$inferSelect;

function toBucket(b: BucketRow, allocs: (typeof bucketAllocations.$inferSelect)[]): Bucket {
  const p = b.permission as { usdcCap: string; periodDays: number; expires: string; hash: string; tokenPermissions: string[] };
  return {
    id: b.id, userId: b.userId, name: b.name, usdcTotal: b.usdcTotal, risk: b.risk, automation: b.automation, status: b.status,
    allocations: allocs.map((a) => ({ companyId: a.companyId, pct: a.pct, cashLeft: a.cashLeft, tokenHeld: a.tokenHeld })),
    permission: { ...p, usdcCap: BigInt(p.usdcCap) },
  };
}

export function markToQuote(m: typeof tokenMarks.$inferSelect, decimals: number): LiveQuote {
  const reasons = [m.staleReason, m.dex ? null : 'no DEX price'].filter(Boolean);
  return {
    token: m.token, companyId: m.companyId, side: 'buy',
    dex: m.dex ?? 0n, ...(m.nav !== null ? { nav: m.nav } : {}), gap: m.gap ?? 0,
    referenceSource: m.referenceSource, stale: m.stale || !m.dex,
    ...(reasons.length ? { staleReason: [...new Set(reasons)].join('; ') } : {}),
    paused: m.paused, tokenDecimals: decimals, amountIn: 0n, amountOut: 0n, quotedAt: m.readAt,
  };
}

/** Wallet spend already used against the permission cap: buys that went through or are going. */
export async function spentAgainstCap(db: SystemDb, bucketId: string): Promise<bigint> {
  const [row] = await db.select({ total: sum(orderIntents.usdcAmount) }).from(orderIntents)
    .where(and(eq(orderIntents.bucketId, bucketId), eq(orderIntents.action, 'buy'), inArray(orderIntents.state, ['submitting', 'submitted', 'confirmed'])));
  return row?.total ? BigInt(row.total) : 0n;
}

export async function runDecisions(
  db: SystemDb, opts: { runId: string; asOf: Date; companyId?: string; bucketId?: string }, deps: DecisionsDeps,
): Promise<DecisionsStats> {
  const asOf = opts.asOf.toISOString();
  const runDate = asOf.slice(0, 10);
  const config = engineConfig();
  const stats: DecisionsStats = { runId: opts.runId, asOf, decisions: 0, holds: 0, intents: 0, duplicates: 0, skipped: [] };

  const bucketRows = await db.select().from(buckets).where(ne(buckets.status, 'closed'));
  for (const b of bucketRows) {
    if (opts.bucketId && b.id !== opts.bucketId) continue;     // e.g. a news scenario decides only for its test bucket
    const allocs = await db.select().from(bucketAllocations).where(eq(bucketAllocations.bucketId, b.id));
    const bucket = toBucket(b, allocs);
    const wallet = await deps.walletState(bucket, { db, asOf: opts.asOf });
    const gate = config.risk[bucket.risk].gate;

    for (const allocation of bucket.allocations) {
      const companyId = allocation.companyId;
      if (opts.companyId && opts.companyId !== companyId) continue;
      const skip = (why: string) => stats.skipped.push({ bucketId: bucket.id, companyId, why });

      // Research: last night's row or older, never today's
      const [rs] = await db.select().from(researchSignals)
        .where(and(eq(researchSignals.companyId, companyId), eq(researchSignals.signalVersion, SIGNAL_VERSION), lt(researchSignals.date, runDate)))
        .orderBy(desc(researchSignals.date)).limit(1);
      if (!rs) { skip('no research signal yet'); continue; }

      // Live price: the latest 15-minute mark at or before asOf
      const [mark] = await db.select({ m: tokenMarks, decimals: tokens.decimals }).from(tokenMarks)
        .innerJoin(tokens, eq(tokens.address, tokenMarks.token))
        .where(and(eq(tokenMarks.companyId, companyId), lte(tokenMarks.slot, asOf)))
        .orderBy(desc(tokenMarks.slot)).limit(1);
      if (!mark) { skip('no price mark yet'); continue; }

      // News: Alex's latest score at this bucket's gate, if recent
      const newsFrom = new Date(opts.asOf.getTime() - NEWS_MAX_AGE_HOURS * 3600_000).toISOString();
      const [ns] = await db.select().from(newsScores)
        .where(and(eq(newsScores.companyId, companyId), eq(newsScores.gate, gate), lte(newsScores.createdAt, asOf), gte(newsScores.createdAt, newsFrom)))
        .orderBy(desc(newsScores.createdAt)).limit(1);
      const news: NewsScore = ns
        ? { companyId, runId: ns.runId, gate, S: ns.S, E: ns.E, D: ns.D, clusterIds: ns.clusterIds }
        : { companyId, runId: opts.runId, gate, S: 0, E: 0, D: 0, clusterIds: [] };
      const clusters = news.clusterIds.length
        ? (await db.select().from(claimClusters).where(inArray(claimClusters.id, news.clusterIds))) as unknown as ClaimCluster[]
        : [];

      // Spending today, and the last trade on this bucket and stock
      // Only trades that happened or are under way count. An unapproved suggestion
      // isn't one: counting it said "you already bought today" before the user had.
      const live = and(eq(orderIntents.bucketId, bucket.id), notInArray(orderIntents.state, DEAD_STATES),
        sql`not (${pendingSuggestion})`, lte(orderIntents.createdAt, asOf));
      const [spent] = await db.select({ total: sum(orderIntents.usdcAmount) }).from(orderIntents)
        .where(and(live, eq(orderIntents.action, 'buy'), eq(orderIntents.runDate, runDate)));
      const [last] = await db.select({ i: orderIntents, F: stockScores.F }).from(orderIntents)
        .innerJoin(stockScores, eq(stockScores.id, orderIntents.stockScoreId))
        .where(and(live, eq(orderIntents.companyId, companyId)))
        .orderBy(desc(orderIntents.createdAt)).limit(1);
      let lastAction: DecisionInput['lastAction'];
      if (last) {
        const [inside] = await db.select({ id: stockScores.id }).from(stockScores)
          .where(and(eq(stockScores.bucketId, bucket.id), eq(stockScores.companyId, companyId),
            sql`${stockScores.asOf} > ${last.i.createdAt}`, lte(stockScores.asOf, asOf), sql`abs(${stockScores.F}) <= ${config.deadZone}`))
          .limit(1);
        lastAction = { action: last.i.action, F: last.F, at: last.i.createdAt, reArmed: !!inside };
      }

      const input: DecisionInput = {
        asOf, runId: opts.runId, bucket, allocation, wallet, news, clusters,
        research: { companyId, date: rs.date, R: rs.R, metrics: rs.metrics, eventSensitivity: rs.eventSensitivity, signalVersion: rs.signalVersion },
        quote: markToQuote(mark.m, mark.decimals),
        ...(lastAction ? { lastAction } : {}),
        spentToday: spent?.total ? BigInt(spent.total) : 0n,
        config,
      };

      let out;
      try { out = decide(input); } catch (err) { skip(`decide failed: ${(err as Error).message}`); continue; }
      stats.decisions++;

      await db.insert(stockScores).values({
        id: out.score.id, companyId, runId: opts.runId, bucketId: bucket.id, gate: out.score.gate,
        S: out.score.S, E: out.score.E, D: out.score.D, R: out.score.R, F: out.score.F, clusterIds: out.score.clusterIds,
        action: out.intent?.action === 'sell' ? 'sell' : out.intent ? 'buy' : 'hold',
        engineVersion: config.engineVersion, asOf, trace: out.trace,
      }).onConflictDoNothing();

      if (!out.intent) { stats.holds++; continue; }
      const intent = out.intent;
      const reason = await explainDecision(out, opts.runId, deps.infer);
      const row = {
        key: intent.key, bucketId: intent.bucketId, companyId, action: intent.action as 'buy' | 'sell',
        usdcAmount: intent.usdcAmount ?? null, tokenAmount: intent.tokenAmount ?? null, route: intent.route,
        stockScoreId: intent.stockScoreId, inputs: intent.inputs, inputsHash: intent.inputsHash!, trace: intent.trace,
        reason, state: intent.state, engineVersion: intent.engineVersion, runDate, createdAt: asOf, updatedAt: asOf,
      };
      // An older suggestion for this plan and stock that nobody approved is superseded by
      // this newer decision, so Approvals shows one up-to-date suggestion per stock.
      await db.update(orderIntents)
        .set({ state: 'expired', updatedAt: asOf,
          trace: sql`${orderIntents.trace} || ${JSON.stringify(['replaced by a newer suggestion'])}::jsonb` })
        .where(and(eq(orderIntents.bucketId, bucket.id), eq(orderIntents.companyId, companyId),
          pendingSuggestion, ne(orderIntents.key, intent.key), lte(orderIntents.createdAt, asOf)));

      // The key is per plan, stock and decision time: re-running the same run never
      // duplicates. A dead or still-pending intent with this key is replaced.
      const { key: _key, ...fresh } = row;
      const inserted = await db.insert(orderIntents).values(row)
        .onConflictDoUpdate({ target: orderIntents.key, set: fresh, setWhere: sql`${inArray(orderIntents.state, DEAD_STATES)} or (${pendingSuggestion})` })
        .returning({ key: orderIntents.key });

      // Never drop silently: say why no new intent was written.
      if (!inserted.length) {
        stats.duplicates++;
        skip(`kept today's live ${intent.action} (intent ${intent.key.slice(0, 12)}…); a new one replaces it only after it fails or is dismissed`);
        continue;
      }
      stats.intents++;
      if (intent.route === 'execute') await deps.enqueueTrade?.(intent.key);
    }
  }
  return stats;
}
