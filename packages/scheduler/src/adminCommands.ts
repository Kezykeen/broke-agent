// Runs the commands admins queue from the admin page (admin_commands table).
// The API only inserts a 'queued' row; this loop, inside the worker, claims one
// at a time, runs it like the CLI would, and stores the output or the error.
import { eq, sql } from 'drizzle-orm';
import { adminCommands, type SystemDb } from '@broke-agent/db/pg';
import { backfillAll, backfillCompany, buildUniverse, computeResearch, priceWatch, updatePrices } from '@broke-agent/research';
import { analyse, handleCollect, handleNewsRun } from '@broke-agent/listening';
import { runDecisions } from './decisionsRun.ts';
import { listeningDeps } from './listeningWorkers.ts';
import { cleanScenarios, runScenario, sendNews, type NewsKind, type Scenario } from './scenarios.ts';
import { liveWalletState } from './executionWorkers.ts';
import { chainReceiptReader, recordLandedTrade } from '@broke-agent/executor/onchain';

type Row = typeof adminCommands.$inferSelect;

/** Make bigints JSON-safe for the output column. */
const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));

export interface AdminCommandDeps {
  /** Hands an Autopilot order to trades.execute (the worker passes pg-boss). */
  enqueueTrade?: (intentKey: string) => Promise<void>;
}

export async function runAdminCommand(db: SystemDb, row: Pick<Row, 'id' | 'command' | 'args' | 'requestedBy'>, cmdDeps: AdminCommandDeps = {}): Promise<unknown> {
  const a = row.args ?? {};
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const runId = `admin:${row.command}:${row.id}`;
  const deps = () => listeningDeps(db);
  switch (row.command) {
    case 'universe': return buildUniverse(db);
    case 'backfill': return a.companyId ? backfillCompany(db, a.companyId) : backfillAll(db);
    case 'prices': return updatePrices(db, { date: a.date ?? today });
    case 'research': return computeResearch(db, { date: a.date ?? today });
    case 'watch': return priceWatch(db);
    case 'collect': return handleCollect(db, deps(), runId);
    case 'analyse': return analyse(db, deps(), a.companyId, runId);
    case 'news-run': return handleNewsRun(db, deps(), runId);
    case 'decisions': return runDecisions(db, { runId, asOf: now, companyId: a.companyId || undefined },
      { walletState: liveWalletState, infer: deps().infer, enqueueTrade: cmdDeps.enqueueTrade });
    case 'scenario': return runScenario(db, deps(), a.scenario as Scenario, a.companyId, now,
      a.target === 'mine' ? { wallet: row.requestedBy, walletState: liveWalletState } : {});
    case 'send-news': {
      if (a.target === 'wallet' && !a.wallet) throw new Error('enter the wallet address for "One wallet"');
      if (!cmdDeps.enqueueTrade) throw new Error('trades cannot be queued here: run this from the worker');
      return sendNews(db, deps(), a.news as NewsKind, a.companyId, now, {
        wallet: a.target === 'wallet' ? a.wallet : undefined,
        walletState: liveWalletState,
        enqueueTrade: cmdDeps.enqueueTrade,
        refreshPrices: () => priceWatch(db),
      });
    }
    case 'scenario-clean': return cleanScenarios(db);
    // Queued by the app's Retry button (POST /api/trades/retry), not shown on the admin page:
    // decide again for one plan and stock with today's data.
    case 'retry-decision': return runDecisions(db, { runId, asOf: now, companyId: a.companyId, bucketId: a.bucketId },
      { walletState: liveWalletState, infer: deps().infer, enqueueTrade: cmdDeps.enqueueTrade });
    case 'record-trade': return recordLandedTrade(db, { intentKey: a.intentKey, txHash: a.txHash, by: row.requestedBy }, chainReceiptReader());
    default: throw new Error(`unknown command ${row.command}`);
  }
}

/** Claim the oldest queued command, so two workers never run the same one. */
async function claim(db: SystemDb): Promise<Row | null> {
  const res = await db.execute(sql`
    update admin_commands set status = 'running', started_at = now()
    where id = (select id from admin_commands where status = 'queued' order by requested_at limit 1 for update skip locked)
    returning id, command, args, requested_by as "requestedBy"`);
  const rows = ((res as unknown as { rows?: Row[] }).rows ?? (res as unknown as Row[]));
  return rows[0] ?? null;
}

export async function runNextAdminCommand(db: SystemDb, cmdDeps: AdminCommandDeps = {}): Promise<string | null> {
  const row = await claim(db);
  if (!row) return null;
  try {
    const output = await runAdminCommand(db, row, cmdDeps);
    await db.update(adminCommands).set({ status: 'done', finishedAt: new Date().toISOString(), output: plain(output ?? null) })
      .where(eq(adminCommands.id, row.id));
  } catch (err) {
    await db.update(adminCommands).set({ status: 'failed', finishedAt: new Date().toISOString(), error: (err as Error).message?.slice(0, 2000) ?? String(err) })
      .where(eq(adminCommands.id, row.id));
  }
  return row.id;
}

/**
 * Poll for queued commands every few seconds, one at a time. Commands left
 * 'running' by a worker that died are marked failed at start-up.
 */
export async function startAdminCommandLoop(db: SystemDb, everyMs = 5000, cmdDeps: AdminCommandDeps = {}): Promise<() => void> {
  await db.update(adminCommands).set({ status: 'failed', finishedAt: new Date().toISOString(), error: 'The worker restarted while this was running.' })
    .where(eq(adminCommands.status, 'running'));
  let busy = false;
  let stopped = false;
  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try { while (!stopped && await runNextAdminCommand(db, cmdDeps)) { /* drain the queue */ } } catch (err) { console.error('[admin commands]', err); } finally { busy = false; }
  };
  const timer = setInterval(() => void tick(), everyMs);
  void tick();
  return () => { stopped = true; clearInterval(timer); };
}

