// Postgres schema for the whole system (research, listening, wallet books).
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
  bigserial, pgTable, primaryKey, serial, text, timestamp, vector,
} from 'drizzle-orm/pg-core';
import { EMBEDDING_DIMS, type ClaimType, type ResearchMetrics } from '@broke-agent/contracts';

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

// ---------------------------------------------------------------------------
// Listening and inference (Alex, PRD I5). Alex writes these; claim_clusters
// and news_scores above stay the published output (I6).
//
// Embeddings are pgvector vector(512) columns (the extension is created by
// migration 0001; PGlite loads it via @electric-sql/pglite-pgvector). Joining a
// cluster compares a handful of open centroids in code; the HNSW index serves
// similarity search over past claims (similarClaims in listening).
// ---------------------------------------------------------------------------

/** Source reputation (F13): seeded from listening's sources.seed.json, then every new domain or account seen. */
export const sources = pgTable('sources', {
  id: text('id').primaryKey(),                      // 'reuters.com', 'sec.gov', 'farcaster:dwr'
  kind: text('kind').$type<'filing' | 'press' | 'outlet' | 'social'>().notNull(),
  name: text('name').notNull(),
  tier: integer('tier').notNull(),                  // 0 primary, 1 major wire, 2 established, 3 minor, 4 unknown
  reputation: doublePrecision('reputation').notNull(), // 0 to 1, from the tier for now
  seeded: boolean('seeded').notNull().default(false),
  firstSeenAt: ts('first_seen_at').notNull(),
  hits: integer('hits').notNull().default(0),
  misses: integer('misses').notNull().default(0),
});

/** One stored item per story copy (F1 to F4). Unique by canonical URL and by content hash. */
export const rawItems = pgTable('raw_items', {
  id: text('id').primaryKey(),
  collector: text('collector').notNull(),           // 'finnhub' | 'sec_8k' | 'neynar'
  sourceId: text('source_id').notNull(),
  externalId: text('external_id').notNull(),
  url: text('url').notNull(),
  canonicalUrl: text('canonical_url').notNull().unique(),
  publisher: text('publisher').notNull(),
  title: text('title').notNull(),
  text: text('text').notNull(),
  contentHash: text('content_hash').notNull().unique(),
  minhash: jsonb('minhash').$type<number[]>(),
  originGroupId: text('origin_group_id').notNull(),
  companyIds: jsonb('company_ids').$type<string[]>().notNull(),
  publishedAt: ts('published_at').notNull(),
  fetchedAt: ts('fetched_at').notNull(),
}, (t) => [index('raw_items_published_idx').on(t.publishedAt), index('raw_items_origin_idx').on(t.originGroupId)]);

/** Each collector's cursor, so a run only asks for what is new. */
export const collectorCursors = pgTable('collector_cursors', {
  collector: text('collector').primaryKey(),
  cursor: text('cursor'),
  updatedAt: ts('updated_at').notNull(),
});

/**
 * One row per item and company once analysed: the inference results, the
 * claim embedding and the cluster it joined. status says why an item has no
 * cluster ('not_news', 'off_topic', 'rejected' when a quote check failed).
 */
export const clusterItems = pgTable('cluster_items', {
  itemId: text('item_id').notNull().references(() => rawItems.id),
  companyId: text('company_id').notNull(),
  status: text('status').$type<'clustered' | 'not_news' | 'off_topic' | 'rejected' | 'stale'>().notNull(),
  clusterId: text('cluster_id'),
  claim: text('claim'),
  claimType: text('claim_type'),
  direction: integer('direction'),
  confidence: doublePrecision('confidence'),
  quote: text('quote'),
  contentQuality: doublePrecision('content_quality'),
  injectionFlag: boolean('injection_flag').notNull().default(false),
  embedding: vector('embedding', { dimensions: EMBEDDING_DIMS }),   // pgvector
  note: text('note'),
  analysedAt: ts('analysed_at').notNull(),
}, (t) => [
  primaryKey({ columns: [t.itemId, t.companyId] }),
  index('cluster_items_cluster_idx').on(t.clusterId),
  index('cluster_items_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
]);

/** Clustering state kept apart from claim_clusters, so decide()'s input snapshot never carries vectors. */
export const clusterState = pgTable('cluster_state', {
  clusterId: text('cluster_id').primaryKey(),
  companyId: text('company_id').notNull(),
  claimType: text('claim_type').notNull(),
  direction: integer('direction').notNull(),
  centroid: vector('centroid', { dimensions: EMBEDDING_DIMS }).notNull(),
  n: integer('n').notNull(),
  firstSeen: ts('first_seen').notNull(),
  lastItemAt: ts('last_item_at').notNull(),
  contradictedAt: ts('contradicted_at'),            // set once when a primary source settles against it
  closedAt: ts('closed_at'),
}, (t) => [index('cluster_state_company_idx').on(t.companyId, t.lastItemAt)]);

/** infer() result cache. key = sha256 of JCS({ task, version, input }). */
export const llmCache = pgTable('llm_cache', {
  key: text('key').primaryKey(),
  task: text('task').notNull(),
  output: jsonb('output').notNull(),
  createdAt: ts('created_at').notNull(),
});

/** One row per vendor tried (or cache hit) for every infer() call. */
export const llmCalls = pgTable('llm_calls', {
  id: serial('id').primaryKey(),
  runId: text('run_id').notNull(),
  task: text('task').notNull(),
  caller: text('caller').notNull(),
  vendor: text('vendor'),
  model: text('model'),
  attempts: integer('attempts').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  costMicroUsd: big('cost_micro_usd'),              // null: unpriced, not free
  costSource: text('cost_source').$type<'reported' | 'estimated' | 'unpriced' | 'not_billed' | 'cache'>().notNull(),
  cacheHit: boolean('cache_hit').notNull(),
  durationMs: integer('duration_ms').notNull(),
  errorKind: text('error_kind'),
  at: ts('at').notNull(),
}, (t) => [index('llm_calls_at_idx').on(t.at)]);

/**
 * Per-wallet durable book (prefs, fills, budget, spend permission).
 * `payload` is JSON with bigint encoded as {__bigint:"…"}.
 * Named wallet_books so it stays clear of the relational `buckets` tables.
 */
export const walletBooks = pgTable('wallet_books', {
  userId: text('user_id').primaryKey(),
  payload: text('payload').notNull(),
  watchedSymbols: text('watched_symbols').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
});

/**
 * Commands an admin starts from the admin page. The API only queues a row; the
 * worker claims it (status queued -> running -> done | failed) and stores the output,
 * so long jobs are not cut off by the serverless time limit.
 */
export const adminCommands = pgTable('admin_commands', {
  id: text('id').primaryKey(),
  command: text('command').notNull(),
  args: jsonb('args').$type<Record<string, string>>().notNull(),
  status: text('status').$type<'queued' | 'running' | 'done' | 'failed'>().notNull(),
  requestedBy: text('requested_by').notNull(),
  requestedAt: ts('requested_at').notNull(),
  startedAt: ts('started_at'),
  finishedAt: ts('finished_at'),
  output: jsonb('output'),
  error: text('error'),
}, (t) => [index('admin_commands_status_idx').on(t.status, t.requestedAt)]);

/**
 * One row per step of a trade (start, each landed transaction, the outcome) and
 * every trade error, so admins can read what happened without server logs.
 */
export const tradeEvents = pgTable('trade_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  at: ts('at').notNull().defaultNow(),
  level: text('level').$type<'info' | 'warn' | 'error'>().notNull(),
  intentKey: text('intent_key'),
  userId: text('user_id'),
  companyId: text('company_id'),
  step: text('step').notNull(),
  status: text('status').notNull(),
  code: text('code'),
  txHash: text('tx_hash'),
  message: text('message'),
}, (t) => [index('trade_events_at_idx').on(t.at), index('trade_events_intent_idx').on(t.intentKey)]);
