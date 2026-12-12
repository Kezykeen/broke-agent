// The worker process: applies migrations, starts pg-boss, creates every queue
// and schedule, and works research, listening, and execution queues.
// Optionally serves /data/*.
//
//   POSTGRES_URL=postgres://... DATA_API_PORT=8787 yarn workspace @broke-agent/scheduler worker
//   On Render, PORT is set for you; a free Web Service can host this process.
//
// Needs a real Postgres server (pg-boss does not run on PGlite) and a
// long-running host (not Vercel): Railway, Render or Fly.io all work.
import { PgBoss } from 'pg-boss';
import { getPostgresUrl, openSystemDb, poolMax } from '@broke-agent/db/pg';
import { startAdminCommandLoop } from './adminCommands.ts';
import { serveDataApi } from './dataServer.ts';
import { liveWalletState, registerExecutionWorkers } from './executionWorkers.ts';
import { listeningDeps, registerListeningWorkers } from './listeningWorkers.ts';
import { registerWorkers, setupQueues } from './workers.ts';
import { keys } from './jobs.ts';

const { db, close } = await openSystemDb();
// pg-boss holds its pool plus one LISTEN connection, so it needs a session-mode URL.
const boss = new PgBoss({ connectionString: getPostgresUrl(), max: poolMax('PGBOSS_POOL_MAX', 4) });
boss.on('error', (err) => console.error('[pg-boss]', err));
await boss.start();
await setupQueues(boss);
const deps = listeningDeps(db);
await registerWorkers(boss, db, {
  infer: deps.infer,
  walletState: liveWalletState,
});
await registerListeningWorkers(boss, db, deps);
await registerExecutionWorkers(boss, db);
// Commands queued from the admin page (Actions tab).
// Autopilot orders from admin commands (Send news, Run decisions) go to the same
// trades.execute queue as the scheduled decisions.
const stopAdminCommands = await startAdminCommandLoop(db, 5000, {
  enqueueTrade: async (intentKey) => { await boss.send('trades.execute', { intentKey }, { singletonKey: keys.trade(intentKey) }); },
});

// Render injects PORT and only routes to a process bound on that port.
// DATA_API_PORT is the local override when PORT is unset.
const port = Number(process.env.PORT || process.env.DATA_API_PORT);
const server = port ? serveDataApi(db, port) : null;
console.log(`worker up${server ? `, /data/* on 0.0.0.0:${port}` : ''}`);

async function shutdown() {
  stopAdminCommands();
  server?.close();
  await boss.stop();
  await close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
