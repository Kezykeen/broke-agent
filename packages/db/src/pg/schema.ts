// Postgres schema for the whole system (Precious, PRD F12).
//
// Kept apart from ../schema.ts, which is PeeKay's libsql `books` table, so the
// two stores can live side by side until the books move to Postgres.
//
// Conventions:
//   - companyId is the lowercase ticker with '.' as '-', e.g. 'nvda', 'brk-b'
//     (same rule as packages/marketdata's companyForSymbol).
//   - Money is micro-USDC and token amounts are raw units, both numeric(78,0)
//     read back as bigint, so nothing is ever rounded through a float.
//   - Dates are 'YYYY-MM-DD' strings; times are timestamptz ISO strings.
//   - Every research row carries the date it describes, so a query can always
//     say "only rows dated before asOf" (no look-ahead).
import {
  boolean, date, doublePrecision, index, integer, jsonb, numeric,
  pgTable, primaryKey, serial, text, timestamp,
} from 'drizzle-orm/pg-core';
import type { ClaimType, ResearchMetrics } from '@broke-agent/contracts';

const big = (name: string) => numeric(name, { precision: 78, scale: 0, mode: 'bigint' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });
const day = (name: string) => date(name, { mode: 'string' });

// ---------------------------------------------------------------------------
// Universe (F1): written weekly by universe.build
// ---------------------------------------------------------------------------

export const companies = pgTable('companies', {
  id: text('id').primaryKey(),
  ticker: text('ticker').notNull(),                 // 'NVDA', 'BRK.B'
  isin: text('isin').notNull(),
  name: text('name').notNull(),
  aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
  cik: integer('cik'),                              // SEC id, for EDGAR
  status: text('status').$type<'tradable' | 'watch_only' | 'not_listed'>().notNull(),
  marketCap: doublePrecision('market_cap'),         // USD, used to rank the universe
  rank: integer('rank'),
  updatedAt: ts('updated_at').notNull(),
});

export const tokens = pgTable('tokens', {
  address: text('address').primaryKey(),            // EIP-55 checksummed, Base
  companyId: text('company_id').notNull().references(() => companies.id),
  symbol: text('symbol').notNull(),                 // 'NVDAc'
  decimals: integer('decimals').notNull(),
  multiplierWad: big('multiplier_wad').notNull(),
  navFeedAddress: text('nav_feed_address'),         // null: no Chainlink NAV feed
  pausedFeatures: jsonb('paused_features').$type<number[]>().notNull().default([]),
  totalSupply: doublePrecision('total_supply'),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [index('tokens_company_idx').on(t.companyId)]);

// ---------------------------------------------------------------------------
// Price history (F2, F3). Keyed by symbol so the benchmark (SPY) fits too.
// ---------------------------------------------------------------------------

export const prices = pgTable('prices', {
  symbol: text('symbol').notNull(),
  date: day('date').notNull(),
  open: doublePrecision('open'),
  high: doublePrecision('high'),
  low: doublePrecision('low'),
  close: doublePrecision('close').notNull(),        // as served: split-adjusted, not dividend-adjusted
  volume: doublePrecision('volume'),
  source: text('source').notNull(),
  fetchedAt: ts('fetched_at').notNull(),
}, (t) => [primaryKey({ columns: [t.symbol, t.date] })]);

export const corporateActions = pgTable('corporate_actions', {
  symbol: text('symbol').notNull(),
  date: day('date').notNull(),
  kind: text('kind').$type<'split' | 'dividend'>().notNull(),
  value: doublePrecision('value').notNull(),        // split: new shares per old share; dividend: USD per share
  source: text('source').notNull(),
}, (t) => [primaryKey({ columns: [t.symbol, t.date, t.kind] })]);

export const earningsEvents = pgTable('earnings_events', {
  symbol: text('symbol').notNull(),
  date: day('date').notNull(),                      // the day results were reported
  reportedEps: doublePrecision('reported_eps'),
  estimatedEps: doublePrecision('estimated_eps'),
  surprisePct: doublePrecision('surprise_pct'),
  source: text('source').notNull(),
}, (t) => [primaryKey({ columns: [t.symbol, t.date] })]);

export const fundamentals = pgTable('fundamentals', {
  companyId: text('company_id').notNull(),
  concept: text('concept').notNull(),               // e.g. 'EarningsPerShareDiluted'
  periodEnd: day('period_end').notNull(),
  filed: day('filed').notNull(),                    // look-ahead guard: usable only after this day
  form: text('form').notNull(),
  value: doublePrecision('value').notNull(),
  unit: text('unit').notNull(),
}, (t) => [primaryKey({ columns: [t.companyId, t.concept, t.periodEnd, t.filed] })]);

// ---------------------------------------------------------------------------
// Research (F3, F5, F6)
// ---------------------------------------------------------------------------

export const metrics = pgTable('metrics', {
  symbol: text('symbol').notNull(),
  date: day('date').notNull(),
  close: doublePrecision('close').notNull(),
  ma50: doublePrecision('ma50'),
  ma200: doublePrecision('ma200'),
  ret12m: doublePrecision('ret12m'),
  vol30: doublePrecision('vol30'),
  vol90: doublePrecision('vol90'),
  drawdown: doublePrecision('drawdown'),
  beta: doublePrecision('beta'),
  avgVolume30: doublePrecision('avg_volume30'),
  dailyMoveSd: doublePrecision('daily_move_sd'),    // sd of 1-day returns over 90 days: a "normal" move
}, (t) => [primaryKey({ columns: [t.symbol, t.date] })]);

export const researchSignals = pgTable('research_signals', {
  companyId: text('company_id').notNull(),
  date: day('date').notNull(),
  signalVersion: text('signal_version').notNull(),
  R: doublePrecision('r').notNull(),
  components: jsonb('components').$type<Record<string, number | null>>().notNull(),
  metrics: jsonb('metrics').$type<ResearchMetrics>().notNull(),
  eventSensitivity: jsonb('event_sensitivity').$type<{ claimType: ClaimType; relevance: number }[]>().notNull(),
}, (t) => [primaryKey({ columns: [t.companyId, t.date, t.signalVersion] })]);

export const eventSensitivity = pgTable('event_sensitivity', {
  companyId: text('company_id').notNull(),
  claimType: text('claim_type').notNull(),
  asOf: day('as_of').notNull(),                     // built only from events before this day
  n: integer('n').notNull(),
  mean1d: doublePrecision('mean_1d'),
  sd1d: doublePrecision('sd_1d'),
  mean5d: doublePrecision('mean_5d'),
  sd5d: doublePrecision('sd_5d'),
  meanAbs1d: doublePrecision('mean_abs_1d'),
  normalAbs1d: doublePrecision('normal_abs_1d'),
  relevance: doublePrecision('relevance').notNull(),
  source: text('source').$type<'history' | 'prior'>().notNull(),
}, (t) => [primaryKey({ columns: [t.companyId, t.claimType, t.asOf] })]);

// ---------------------------------------------------------------------------
// Live prices (F4): one row per token per 15-minute slot
// ---------------------------------------------------------------------------

export const tokenMarks = pgTable('token_marks', {
  token: text('token').notNull(),
  slot: ts('slot').notNull(),
  companyId: text('company_id').notNull(),
  dex: big('dex_micro'),                            // micro-USDC per whole token; null if no pool quote
  nav: big('nav_micro'),                            // micro-USDC per whole token; null if no feed
  navUpdatedAt: ts('nav_updated_at'),
  multiplierWad: big('multiplier_wad'),
  gap: doublePrecision('gap'),
  stale: boolean('stale').notNull(),
  staleReason: text('stale_reason'),
  paused: boolean('paused').notNull(),
  referenceSource: text('reference_source').$type<'nav' | 'offchain'>().notNull(),
  blockNumber: big('block_number'),
  readAt: ts('read_at').notNull(),
}, (t) => [primaryKey({ columns: [t.token, t.slot] }), index('token_marks_company_idx').on(t.companyId, t.slot)]);

/** Multiplier changes seen by the price watch (scheduled or now effective). */
export const chainEvents = pgTable('chain_events', {
  id: serial('id').primaryKey(),
  token: text('token').notNull(),
  kind: text('kind').notNull(),                     // 'multiplier_scheduled' | 'multiplier_changed'
  data: jsonb('data').$type<Record<string, string>>().notNull(),
  detectedAt: ts('detected_at').notNull(),
});

// ---------------------------------------------------------------------------
// Shared with Alex (contract I6). Alex writes; decide() reads.
// ---------------------------------------------------------------------------

export const claimClusters = pgTable('claim_clusters', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull(),
  claim: text('claim').notNull(),
  claimType: text('claim_type').notNull(),
  direction: integer('direction').notNull(),
  confidence: doublePrecision('confidence').notNull(),
  sources: jsonb('sources').notNull(),
  primaryMatch: doublePrecision('primary_match').notNull(),
  marketConfirmation: doublePrecision('market_confirmation').notNull(),
  relevance: doublePrecision('relevance').notNull(),
  factors: jsonb('factors').notNull(),
  validity: doublePrecision('validity').notNull(),
  firstSeen: ts('first_seen').notNull(),
  updatedAt: ts('updated_at').notNull(),
  status: text('status').notNull(),
}, (t) => [index('claim_clusters_company_idx').on(t.companyId, t.updatedAt)]);

export const newsScores = pgTable('news_scores', {
  companyId: text('company_id').notNull(),
  runId: text('run_id').notNull(),
  gate: integer('gate').notNull(),
  S: doublePrecision('s').notNull(),
  E: doublePrecision('e').notNull(),
  D: doublePrecision('d').notNull(),
  clusterIds: jsonb('cluster_ids').$type<string[]>().notNull(),
  createdAt: ts('created_at').notNull(),
}, (t) => [primaryKey({ columns: [t.companyId, t.runId, t.gate] })]);

// ---------------------------------------------------------------------------
// Shared with PeeKay (contract I14). PeeKay writes; decide() reads.
// ---------------------------------------------------------------------------

export const buckets = pgTable('buckets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  usdcTotal: big('usdc_total').notNull(),
  risk: text('risk').$type<'conservative' | 'balanced' | 'aggressive'>().notNull(),
  automation: text('automation').$type<'advisor' | 'copilot' | 'autopilot'>().notNull(),
  permission: jsonb('permission').notNull(),        // Bucket['permission'], bigints as strings
  status: text('status').$type<'active' | 'paused' | 'closed'>().notNull(),
});

export const bucketAllocations = pgTable('bucket_allocations', {
  bucketId: text('bucket_id').notNull().references(() => buckets.id),
  companyId: text('company_id').notNull(),
  pct: doublePrecision('pct').notNull(),
  cashLeft: big('cash_left').notNull(),
  tokenHeld: big('token_held').notNull(),
}, (t) => [primaryKey({ columns: [t.bucketId, t.companyId] })]);

// ---------------------------------------------------------------------------
// Decisions (F9): written by decisions.run, read by PeeKay's executor and log
// ---------------------------------------------------------------------------

export const stockScores = pgTable('stock_scores', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull(),
  runId: text('run_id').notNull(),
  bucketId: text('bucket_id'),
  gate: integer('gate').notNull(),
  S: doublePrecision('s').notNull(),
  E: doublePrecision('e').notNull(),
  D: doublePrecision('d').notNull(),
  R: doublePrecision('r').notNull(),
  F: doublePrecision('f').notNull(),
  clusterIds: jsonb('cluster_ids').$type<string[]>().notNull(),
  action: text('action').$type<'buy' | 'sell' | 'hold'>().notNull(),
  engineVersion: text('engine_version').notNull(),
  asOf: ts('as_of').notNull(),
  trace: jsonb('trace').notNull(),
}, (t) => [index('stock_scores_bucket_idx').on(t.bucketId, t.companyId, t.asOf)]);

export const orderIntents = pgTable('order_intents', {
  key: text('key').primaryKey(),                    // sha256 of { bucketId, companyId, runDate, engineVersion }
  bucketId: text('bucket_id').notNull(),
  companyId: text('company_id').notNull(),
  action: text('action').$type<'buy' | 'sell'>().notNull(),
  usdcAmount: big('usdc_amount'),
  tokenAmount: big('token_amount'),
  route: text('route').$type<'suggest' | 'execute'>().notNull(),
  stockScoreId: text('stock_score_id').notNull(),
  inputs: text('inputs').notNull(),                 // RFC 8785 canonical JSON of DecisionInput
  inputsHash: text('inputs_hash').notNull(),
  trace: jsonb('trace').$type<string[]>().notNull(),
  reason: text('reason'),
  state: text('state').notNull(),
  engineVersion: text('engine_version').notNull(),
  runDate: day('run_date').notNull(),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
}, (t) => [index('order_intents_bucket_idx').on(t.bucketId, t.companyId, t.runDate)]);

// ---------------------------------------------------------------------------
// Operations (F13, F14)
// ---------------------------------------------------------------------------

export const runs = pgTable('runs', {
  id: text('id').primaryKey(),
  job: text('job').notNull(),                       // queue name, e.g. 'decisions.run'
  key: text('key').notNull(),                       // the singleton key, e.g. 'decisions:2026-12-08'
  status: text('status').$type<'running' | 'done' | 'failed'>().notNull(),
  startedAt: ts('started_at').notNull(),
  finishedAt: ts('finished_at'),
  stats: jsonb('stats').$type<Record<string, unknown>>(),
  error: text('error'),
}, (t) => [index('runs_job_idx').on(t.job, t.startedAt)]);

/** Daily call counts per paid or rate-limited source, e.g. Alpha Vantage (25 a day). */
export const apiUsage = pgTable('api_usage', {
  source: text('source').notNull(),
  day: day('day').notNull(),
  count: integer('count').notNull(),
}, (t) => [primaryKey({ columns: [t.source, t.day] })]);

/** Postgres cache in front of /data/* upstream calls. */
export const dataCache = pgTable('data_cache', {
  key: text('key').primaryKey(),
  body: jsonb('body').notNull(),
  fetchedAt: ts('fetched_at').notNull(),
  expiresAt: ts('expires_at').notNull(),
});
