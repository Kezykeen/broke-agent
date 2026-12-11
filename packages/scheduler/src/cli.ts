// Run any of Precious's jobs once, by hand, without pg-boss. Works against a
// real Postgres (POSTGRES_URL) or a local PGlite folder (PGLITE_DIR).
//
//   yarn workspace @broke-agent/scheduler cli <command> [args]
//
// Commands:
//   universe                          build the universe from Coinbase (F1)
//   backfill [companyId]              10 years of history; all companies if none given (F2)
//   prices [YYYY-MM-DD]               nightly bars (F3)
//   research [YYYY-MM-DD]             metrics, event sensitivity, R (F3, F5, F6)
//   watch                             one price-watch pass on Base (F4)
//   quote <token> [buy|sell] [amount] live quote for a token address (F8)
//   check <companyId> <claimType> <firstSeenISO> [1|-1|0]   cluster check (F7)
//   demo-bucket                       LOCAL TESTING ONLY: a $100 Balanced Autopilot bucket on NVDA + AAPL
//   decisions [companyId]             one decisions.run (F9)
//   backtest <SYMBOL> <from> <to> [budgetUsd]               research-only replay vs DCA (F11)
//   data <prices|fundamentals> <SYMBOL>                     what /data/* would return (F14)
//   show <table> [limit]              print rows from a table
//
// Alex's listening commands (need DEEPSEEK_API_KEY for analyse; FINNHUB_API_KEY, NEYNAR_API_KEY optional):
//   collect                           one news.collect pass: feeds to raw_items, prints triggers
//   analyse <companyId>               one event-style analysis run for a stock: clusters and news scores
//   news-run                          collect, then analyse every tradable stock (news.run without pg-boss)
//   news <companyId>                  the latest news score and clusters, as PeeKay's decision log reads them
//   explain <companyId>               explain_decision on the stock's latest decision trace
//   scenario <buy|sell|hold|conflict> [companyId]   fabricated news through the real pipeline; prints the decision
//   scenario clean                    remove everything scenarios wrote
import { desc, sql } from 'drizzle-orm';
import * as schema from '@broke-agent/db/pg';
import { openSystemDb } from '@broke-agent/db/pg';
import {
  backfillAll, backfillCompany, backtest, buildUniverse, computeResearch, createCheckCluster, createGetQuote,
  handleDataApi, priceWatch, updatePrices,
} from '@broke-agent/research';
import type { ClaimType } from '@broke-agent/contracts';
import { analyse, createNewsReadApi, handleCollect, handleNewsRun } from '@broke-agent/listening';
import { runDecisions } from './decisionsRun.ts';
import { cleanScenarios, runScenario, SCENARIOS, type Scenario } from './scenarios.ts';
import { listeningDeps } from './listeningWorkers.ts';
import { defaultWalletState } from './workers.ts';

const [cmd, ...args] = process.argv.slice(2);
const today = new Date().toISOString().slice(0, 10);
const print = (v: unknown) => console.log(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x), 2));

const { db, kind, close } = await openSystemDb();
console.error(`[${kind}] ${cmd ?? 'help'}`);
try {
  switch (cmd) {
    case 'universe': print(await buildUniverse(db)); break;
    case 'backfill': print(args[0] ? await backfillCompany(db, args[0]) : await backfillAll(db)); break;
    case 'prices': print(await updatePrices(db, { date: args[0] ?? today })); break;
    case 'research': print(await computeResearch(db, { date: args[0] ?? today })); break;
    case 'watch': print(await priceWatch(db)); break;
    case 'quote': {
      const side = (args[1] ?? 'buy') as 'buy' | 'sell';
      print(await createGetQuote(db)(args[0], side, BigInt(args[2] ?? '0')));
      break;
    }
    case 'check':
      print(await createCheckCluster(db)({
        companyId: args[0], claimType: args[1] as ClaimType, firstSeen: args[2], claim: '(from the command line)',
        direction: Number(args[3] ?? 1) as 1 | -1 | 0,
      }));
      break;
    case 'demo-bucket': {
      const id = 'demo_bucket_bigtech';
      const usdc = (d: number) => BigInt(d * 1e6);
      await db.insert(schema.buckets).values({
        id, userId: 'demo', name: 'Demo Big Tech', usdcTotal: usdc(100), risk: 'balanced', automation: 'autopilot', status: 'active',
        permission: { usdcCap: usdc(100).toString(), periodDays: 30, expires: new Date(Date.now() + 30 * 86400_000).toISOString(), hash: 'demo', tokenPermissions: ['trade:nvda', 'trade:aapl'] },
      }).onConflictDoNothing();
      for (const companyId of ['nvda', 'aapl']) {
        await db.insert(schema.bucketAllocations).values({ bucketId: id, companyId, pct: 50, cashLeft: usdc(50), tokenHeld: 0n }).onConflictDoNothing();
      }
      print({ created: id });
      break;
    }
    case 'decisions': {
      const now = new Date();
      print(await runDecisions(db, { runId: `cli@${now.toISOString()}`, asOf: now, companyId: args[0] }, { walletState: defaultWalletState, infer: listeningDeps(db).infer }));
      break;
    }
    case 'collect': print(await handleCollect(db, listeningDeps(db), `cli-collect@${new Date().toISOString()}`)); break;
    case 'analyse': print(await analyse(db, listeningDeps(db), args[0], `cli-analyse:${args[0]}@${new Date().toISOString()}`)); break;
    case 'scenario': {
      if (args[0] === 'clean') { print({ removed: await cleanScenarios(db) }); break; }
      if (!SCENARIOS.includes(args[0] as Scenario)) throw new Error(`usage: cli scenario <${SCENARIOS.join('|')}|clean> [companyId]`);
      print(await runScenario(db, listeningDeps(db), args[0] as Scenario, args[1]));
      break;
    }
    case 'news-run': print(await handleNewsRun(db, listeningDeps(db), `cli-news@${new Date().toISOString()}`)); break;
    case 'news': print(await createNewsReadApi(db).latestNewsForStock(args[0])); break;
    case 'explain': {
      const [score] = await db.select().from(schema.stockScores).where(sql`${schema.stockScores.companyId} = ${args[0]}`).orderBy(desc(schema.stockScores.asOf)).limit(1);
      if (!score) throw new Error(`no stock_scores row for ${args[0]}; run decisions first`);
      const trace = (score.trace as { detail: string }[]).map((t) => t.detail);
      print(await listeningDeps(db).infer('explain_decision', { trace, action: score.action, companyId: args[0] }, { runId: 'cli-explain', caller: 'app' }));
      break;
    }
    case 'backtest': print(await backtest(db, { symbol: args[0], from: args[1], to: args[2], budgetUsd: Number(args[3] ?? 1000) })); break;
    case 'data': print(await handleDataApi(db, 'GET', `/data/${args[0]}`, new URLSearchParams({ symbol: args[1] ?? '' }))); break;
    case 'show': {
      const table = (schema as unknown as Record<string, unknown>)[args[0]];
      if (!table || typeof table !== 'object') throw new Error(`unknown table ${args[0]}; try companies, tokens, prices, metrics, researchSignals, tokenMarks, stockScores, orderIntents, runs`);
      const t = table as typeof schema.runs;
      const order = 'date' in t ? desc((t as unknown as typeof schema.prices).date) : sql`1`;
      print(await db.select().from(t).orderBy(order).limit(Number(args[1] ?? 10)));
      break;
    }
    default:
      console.log('usage: cli <universe|backfill|prices|research|watch|quote|check|demo-bucket|decisions|backtest|data|show|collect|analyse|news-run|news|explain|scenario> [args]  (see src/cli.ts)');
  }
} finally {
  await close();
}
