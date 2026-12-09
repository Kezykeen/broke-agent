// decide(): one bucket, one stock, one run. Pure: no clock, no database, no
// network, no randomness. Same input, same output, so every decision can be
// replayed and explained. The steps run in a fixed order and each one writes a
// line to the trace; the first step that says "hold" ends the decision.
import type {
  DecisionInput, DecisionOutput, MicroUsdc, OrderIntent, StockScore, TraceStep,
} from '@broke-agent/contracts';
import { canonicalize, intentKey, sha256Hex } from './canonical.ts';

const PPM = 1_000_000n; // sizes are worked out in parts per million to keep bigint maths exact

/** Round half away from zero to 2 decimals: the precision scores are shown at. */
export function round2(x: number): number {
  return (Math.sign(x) * Math.round(Math.abs(x) * 100)) / 100;
}

const usd = (micro: bigint) => `$${(Number(micro) / 1e6).toFixed(2)}`;
const minBig = (...xs: bigint[]) => xs.reduce((a, b) => (b < a ? b : a));

export function decide(input: DecisionInput): DecisionOutput {
  const { bucket, allocation, news, research, quote, wallet, config } = input;
  const companyId = allocation.companyId;
  const risk = config.risk[bucket.risk];
  const trace: TraceStep[] = [];
  const step = (s: TraceStep) => { trace.push(s); return s.passed; };

  // Wiring mistakes are bugs, not market conditions: fail loudly.
  if (news.companyId !== companyId || quote.companyId !== companyId || research.companyId !== companyId) {
    throw new Error(`decide: inputs are for different stocks (${companyId}, ${news.companyId}, ${quote.companyId}, ${research.companyId})`);
  }
  if (news.gate !== risk.gate) {
    throw new Error(`decide: news score is at gate ${news.gate}, but a ${bucket.risk} bucket uses gate ${risk.gate}`);
  }

  const R = research.R;
  let a = risk.newsWeight;
  let F = round2(Math.max(-1, Math.min(1, a * news.S + (1 - a) * R)));

  const score: StockScore = {
    id: `score_${sha256Hex(canonicalize({ runId: input.runId, bucketId: bucket.id, companyId })).slice(0, 24)}`,
    companyId, runId: input.runId, gate: news.gate, bucketId: bucket.id,
    S: news.S, E: news.E, D: news.D, R, F, clusterIds: news.clusterIds,
  };
  const hold = (): DecisionOutput => ({ score: { ...score, F }, trace });

  // 1. Is the bucket switched on?
  if (!step({ step: 'bucket_active', passed: bucket.status === 'active',
    detail: bucket.status === 'active' ? 'Bucket is active' : `Bucket is ${bucket.status}: no trades` })) return hold();

  // 2. A paused token always holds.
  if (!step({ step: 'token_not_paused', passed: !quote.paused,
    detail: quote.paused ? 'Token has paused features: no trades' : 'Token is not paused' })) return hold();

  // 3. Enough evidence? (System Map, Detail B: E below 0.3 holds.)
  const enough = news.E >= config.minEvidence;
  if (!enough && news.E === 0 && config.quietDayResearchOnly) {
    a = 0;
    F = round2(Math.max(-1, Math.min(1, R)));
    step({ step: 'evidence', passed: true, detail: 'No news today: research signal only, F = R', values: { E: 0 } });
  } else if (!step({ step: 'evidence', passed: enough,
    detail: enough ? `Evidence E = ${news.E.toFixed(2)} (needs ${config.minEvidence})`
                   : `Too little evidence: E = ${news.E.toFixed(2)}, needs ${config.minEvidence}`,
    values: { E: news.E } })) return hold();

  // 4. Do the claims mostly agree?
  if (!step({ step: 'disagreement', passed: news.D <= config.maxDisagreement,
    detail: news.D <= config.maxDisagreement
      ? `Claims agree enough: D = ${news.D.toFixed(2)} (limit ${config.maxDisagreement})`
      : `FLAG: strong claims point both ways, D = ${news.D.toFixed(2)} (limit ${config.maxDisagreement})`,
    values: { D: news.D } })) return hold();

  // 5. Final score F = a x S + (1 - a) x R.
  step({ step: 'final_score', passed: true,
    detail: `F = ${a} x S ${news.S.toFixed(2)} + ${round2(1 - a)} x R ${R.toFixed(2)} = ${F.toFixed(2)}`,
    values: { a, S: news.S, R, F } });

  // 6. Outside the dead zone?
  if (!step({ step: 'dead_zone', passed: Math.abs(F) > config.deadZone,
    detail: Math.abs(F) > config.deadZone
      ? `F ${F.toFixed(2)} is past the ${F > 0 ? '+' : '-'}${config.deadZone} line`
      : `F ${F.toFixed(2)} is inside the dead zone (-${config.deadZone} to +${config.deadZone})` })) return hold();
  const action: 'buy' | 'sell' = F > 0 ? 'buy' : 'sell';

  // 7. One action per bucket and stock per day, and no repeat trades on old news.
  const last = input.lastAction;
  const runDate = input.asOf.slice(0, 10);
  if (last) {
    if (!step({ step: 'once_per_day', passed: last.at.slice(0, 10) !== runDate,
      detail: last.at.slice(0, 10) !== runDate ? 'No trade yet today for this stock'
                                               : `Already ${last.action === 'buy' ? 'bought' : 'sold'} this stock today` })) return hold();
    const sameWay = last.action === action;
    const moved = Math.abs(F - last.F) >= config.minFChange;
    const fresh = !sameWay || last.reArmed || moved;
    if (!step({ step: 'fresh_signal', passed: fresh,
      detail: fresh ? 'Signal is new since the last trade'
                    : `Same signal as the last ${last.action} (F ${last.F.toFixed(2)} then, ${F.toFixed(2)} now): old news` })) return hold();
  }

  // 8. Size: grows with distance past the line, shrinks for jumpy stocks.
  const distance = (Math.abs(F) - config.deadZone) / (1 - config.deadZone);
  const pct = risk.minTradePct + (risk.maxTradePct - risk.minTradePct) * distance;
  const vol = research.metrics.vol30;
  const volScale = vol > config.targetVol ? config.targetVol / vol : 1;
  const ppm = BigInt(Math.round(pct * volScale * 1e6));
  const base = action === 'buy' ? allocation.cashLeft : allocation.tokenHeld;
  let amount = (base * ppm) / PPM;
  step({ step: 'size', passed: true,
    detail: `${(pct * volScale * 100).toFixed(1)}% of ${action === 'buy' ? `cash left ${usd(base)}` : 'holding'}`
      + (volScale < 1 ? ` (cut to ${(volScale * 100).toFixed(0)}% for volatility)` : ''),
    values: { distance: round2(distance), pct, volScale } });

  // 9. Guardrails, in fixed order. Price checks first, then money limits.
  const age = (Date.parse(input.asOf) - Date.parse(quote.quotedAt)) / 1000;
  const fresh = !quote.stale && age <= config.guardrails.maxQuoteAgeSec;
  if (!step({ step: 'guardrail:stale_price', passed: fresh,
    detail: fresh ? `Price is ${Math.round(age / 60)} min old`
                  : `Price unusable: ${quote.staleReason ?? `${Math.round(age / 60)} min old`}` })) return hold();

  const gapCap = quote.referenceSource === 'nav' ? config.guardrails.maxGap : config.guardrails.maxGapOffchain;
  if (!step({ step: 'guardrail:price_gap', passed: Math.abs(quote.gap) <= gapCap,
    detail: `DEX vs ${quote.referenceSource === 'nav' ? 'NAV' : 'reference'} gap ${(quote.gap * 100).toFixed(2)}% (limit ${(gapCap * 100).toFixed(1)}%)`,
    values: { gap: quote.gap } })) return hold();

  if (action === 'buy') {
    if (!step({ step: 'guardrail:authorized', passed: wallet.authorized,
      detail: wallet.authorized ? 'Spend permission is valid' : 'Spend permission missing, expired or used up' })) return hold();
    const dailyCap = (bucket.usdcTotal * BigInt(Math.round(config.guardrails.dailyCapPct * 1e6))) / PPM;
    const dailyLeft = dailyCap > input.spentToday ? dailyCap - input.spentToday : 0n;
    const capped = minBig(amount, allocation.cashLeft, dailyLeft, wallet.allowanceLeft, wallet.usdcBalance);
    step({ step: 'guardrail:spend_limits', passed: true,
      detail: capped < amount
        ? `Cut from ${usd(amount)} to ${usd(capped)} by limits (cash left ${usd(allocation.cashLeft)}, today ${usd(dailyLeft)}, allowance ${usd(wallet.allowanceLeft)}, balance ${usd(wallet.usdcBalance)})`
        : `Within cash left, daily cap, allowance and balance`,
      values: { amount: amount.toString(), capped: capped.toString() } });
    amount = capped;
    if (!step({ step: 'guardrail:min_trade', passed: amount >= config.guardrails.minTradeUsdc,
      detail: `${usd(amount)} buy (minimum ${usd(config.guardrails.minTradeUsdc)})` })) return hold();
  } else {
    amount = minBig(amount, allocation.tokenHeld);
    const worth: MicroUsdc = (amount * quote.dex) / 10n ** BigInt(quote.tokenDecimals);
    if (!step({ step: 'guardrail:min_trade', passed: amount > 0n && worth >= config.guardrails.minTradeUsdc,
      detail: amount > 0n ? `Sell worth about ${usd(worth)} (minimum ${usd(config.guardrails.minTradeUsdc)})`
                          : 'Nothing held in this bucket to sell' })) return hold();
  }

  // 10. Route: Autopilot executes; everything else waits for the user.
  // An agent sell also needs the token permission for this stock.
  const canAgentSell = bucket.permission.tokenPermissions.includes(`trade:${companyId}`);
  const route: OrderIntent['route'] =
    bucket.automation === 'autopilot' && (action === 'buy' || canAgentSell) ? 'execute' : 'suggest';
  step({ step: 'route', passed: true,
    detail: route === 'execute' ? 'Autopilot: queued for execution'
                                : `${bucket.automation}${bucket.automation === 'autopilot' ? ' without sell permission' : ''}: needs the user's approval` });

  const inputs = canonicalize(input);
  const intent: OrderIntent = {
    key: intentKey({ bucketId: bucket.id, companyId, runDate, engineVersion: config.engineVersion }),
    bucketId: bucket.id, companyId, action,
    ...(action === 'buy' ? { usdcAmount: amount } : { tokenAmount: amount }),
    route, stockScoreId: score.id,
    inputs, inputsHash: sha256Hex(inputs),
    trace: trace.map((t) => t.detail),
    state: 'created',
    engineVersion: config.engineVersion,
  };
  return { score: { ...score, F }, intent, trace };
}
