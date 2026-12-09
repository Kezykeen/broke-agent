// Precious: market data, metrics, research signal R, checkCluster (I2), live quotes (I13).
export { researchEnv, type ResearchEnv } from './env.ts';
export { buildUniverse, type UniverseResult } from './universe.ts';
export { backfillAll, backfillCompany, backfillSymbol, type BackfillReport } from './backfill.ts';
export { computeResearch, updatePrices, yahooBars, type BarSource } from './nightly.ts';
export { computeMetrics } from './metrics.ts';
export { computeR, computeResearchSignals, R_WEIGHTS, SIGNAL_VERSION, type RInputs } from './signal.ts';
export { CLAIM_TYPES, computeEventSensitivity, PRIOR_RELEVANCE, relevanceFor, sensitivityFromEvents } from './sensitivity.ts';
export { confirmationScore, createCheckCluster, matchFiling, PRIMARY_ITEMS } from './check.ts';
export { buildQuote, createGetQuote, fromSharePrice, toSharePrice, WAD } from './quote.ts';
export { PRICE_MOVE_PCT, priceWatch, slotOf } from './watch.ts';
export { handleDataApi, type DataApiResult, type Paywall } from './dataApi.ts';
export { backtest, type BacktestResult } from './backtest.ts';
export { BudgetExhausted, spendCall } from './sources/alphaVantage.ts';
export { cikForTicker, recentFilings, type Filing } from './sources/edgar.ts';
