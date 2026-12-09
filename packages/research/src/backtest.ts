// F11 (stretch): replay past days through the real decide() and compare with
// plain DCA (the same budget spread evenly over the same days).
//
// There is no news history yet, so this replays the research side only: each
// day uses F = R, built from metrics dated strictly before that day (no
// look-ahead), and trades at that day's close. It answers "is R on its own
// better than DCA?" and is the place to tune R's weights, the dead zone and
// sizes once news history exists.
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Bucket, DecisionInput } from '@broke-agent/contracts';
import { decide, engineConfig } from '@broke-agent/decision';
import { metrics, type SystemDb } from '@broke-agent/db/pg';
import { computeR, SIGNAL_VERSION } from './signal.ts';

export interface BacktestResult {
  symbol: string; from: string; to: string; days: number;
  agent: { value: number; returnPct: number; trades: number; cashLeft: number };
  dca: { value: number; returnPct: number };
}

const ONE = 10n ** 18n; // shares held as 18-decimal units, like a token

export async function backtest(
  db: SystemDb, opts: { symbol: string; from: string; to: string; budgetUsd: number; risk?: Bucket['risk'] },
): Promise<BacktestResult> {
  const risk = opts.risk ?? 'balanced';
  const rows = await db.select().from(metrics)
    .where(and(eq(metrics.symbol, opts.symbol), gte(metrics.date, '1900-01-01'), lte(metrics.date, opts.to))).orderBy(asc(metrics.date));
  const start = rows.findIndex((r) => r.date >= opts.from);
  if (start < 1) throw new Error(`backtest: no metrics for ${opts.symbol} on or before ${opts.from}`);
  const days = rows.slice(start);

  const config = { ...engineConfig(), quietDayResearchOnly: true };
  const budget = BigInt(Math.round(opts.budgetUsd * 1e6));
  let cash = budget;
  let held = 0n;
  let trades = 0;
  let last: DecisionInput['lastAction'];
  let dcaCash = budget;
  let dcaShares = 0;
  const dcaPerDay = opts.budgetUsd / days.length;

  for (const [k, today] of days.entries()) {
    const yesterday = rows[start + k - 1];   // the signal only sees yesterday's numbers
    const { R } = computeR({ ...yesterday, pe: null, medianPe: null });
    const priceMicro = BigInt(Math.round(today.close * 1e6));
    const asOf = `${today.date}T20:00:00Z`;
    const bucket: Bucket = {
      id: 'backtest', userId: 'backtest', name: 'backtest', usdcTotal: budget, risk, automation: 'autopilot',
      allocations: [{ companyId: 'x', pct: 100, cashLeft: cash, tokenHeld: held }],
      permission: { usdcCap: budget, periodDays: 3650, expires: '2100-01-01T00:00:00Z', hash: 'h', tokenPermissions: ['trade:x'] },
      status: 'active',
    };
    const out = decide({
      asOf, runId: `bt:${today.date}`, bucket, allocation: bucket.allocations[0],
      wallet: { bucketId: 'backtest', usdcBalance: cash, allowanceLeft: cash, authorized: true, at: asOf },
      news: { companyId: 'x', runId: 'bt', gate: config.risk[risk].gate, S: 0, E: 0, D: 0, clusterIds: [] },
      clusters: [],
      research: { companyId: 'x', date: yesterday.date, R, signalVersion: SIGNAL_VERSION, eventSensitivity: [],
        metrics: { ma50: 0, ma200: 0, ret12m: 0, vol30: yesterday.vol30 ?? 0, vol90: 0, drawdown: 0, beta: 0 } },
      quote: { token: 'x', companyId: 'x', side: 'buy', dex: priceMicro, nav: priceMicro, gap: 0, referenceSource: 'nav',
        stale: false, paused: false, tokenDecimals: 18, amountIn: 0n, amountOut: 0n, quotedAt: asOf },
      lastAction: last, spentToday: 0n, config,
    });
    if (out.intent?.action === 'buy' && out.intent.usdcAmount) {
      cash -= out.intent.usdcAmount;
      held += (out.intent.usdcAmount * ONE) / priceMicro;
    } else if (out.intent?.action === 'sell' && out.intent.tokenAmount) {
      held -= out.intent.tokenAmount;
      cash += (out.intent.tokenAmount * priceMicro) / ONE;
    }
    if (out.intent) { trades++; last = { action: out.intent.action as 'buy' | 'sell', F: out.score.F, at: asOf, reArmed: false }; }
    else if (last && Math.abs(out.score.F) <= config.deadZone) last = { ...last, reArmed: true };

    dcaCash -= BigInt(Math.round(dcaPerDay * 1e6));
    dcaShares += dcaPerDay / today.close;
  }

  const endPrice = days.at(-1)!.close;
  const agentValue = Number(cash) / 1e6 + (Number(held) / 1e18) * endPrice;
  const dcaValue = Number(dcaCash) / 1e6 + dcaShares * endPrice;
  const pct = (v: number) => Math.round((v / opts.budgetUsd - 1) * 10000) / 100;
  return {
    symbol: opts.symbol, from: days[0].date, to: days.at(-1)!.date, days: days.length,
    agent: { value: Math.round(agentValue * 100) / 100, returnPct: pct(agentValue), trades, cashLeft: Number(cash) / 1e6 },
    dca: { value: Math.round(dcaValue * 100) / 100, returnPct: pct(dcaValue) },
  };
}
