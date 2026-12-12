// Admin monitoring: one read-only snapshot of every job, flow and spend counter.
//
//   GET /api/admin/overview   wallet-signed, and the wallet must be in ADMIN_WALLETS
//
// Sections:
//   jobs      pg-boss queues: schedule, last 24h counts by state, last success,
//             last failure with its error, and anything running now
//   runs      the last runs our own code recorded (runs table), with stats or error
//   pipeline  freshness and backlog per flow: news, research and prices, decisions
//   trading   order intents (fills) by state, buckets and wallet books
//   spend     LLM spend today against the daily cap, by task; rate-limited API usage
//   warnings  plain-language problems worth a look, worked out from the above
import { desc, inArray, sql } from 'drizzle-orm'
import { getPgDb, tradeEvents, type SystemDb } from '@broke-agent/db/pg'
import { JOBS } from '@broke-agent/scheduler/jobs'
import { GAS_ALERT_TRADES, readSpenderGas } from '@broke-agent/executor/onchain'
import { listAdminCommands, queueAdminCommand } from './adminCommandsApi.ts'
import { listAdminTrades } from './adminTrades.ts'
import { AdminDbError, deleteRow, getRow, listTables, tableRows, updateRow } from './adminDb.ts'
import { isAdminWallet } from './adminWallets.ts'
import { requireWalletAuth } from './walletSession.ts'
import { stringifyJson } from './serialize.ts'
import type { AdminOverview, ApiResult, JobSummary } from './types.ts'

type Row = Record<string, unknown>

// Tables a query found missing (database behind on migrations). Reset per overview.
let missingTables = new Set<string>()

/** A query whose table doesn't exist yet returns no rows instead of failing the whole page. */
async function rows(db: SystemDb, query: ReturnType<typeof sql>): Promise<Row[]> {
  try {
    const res = (await db.execute(query)) as unknown as { rows?: Row[] } | Row[]
    return Array.isArray(res) ? res : (res.rows ?? [])
  } catch (err) {
    const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } }
    const code = e.code ?? e.cause?.code
    const msg = e.cause?.message ?? e.message ?? ''
    if (code !== '42P01' && !/does not exist/.test(msg)) throw err
    const m = /relation "([^"]+)" does not exist/.exec(msg)
    missingTables.add(m?.[1] ?? 'unknown')
    return []
  }
}

async function one(db: SystemDb, query: ReturnType<typeof sql>): Promise<Row> {
  return (await rows(db, query))[0] ?? {}
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : new Date(v as string).toISOString())
const ageMinutes = (at: string | null, now: Date): number | null =>
  at ? Math.round((now.getTime() - Date.parse(at)) / 60_000) : null

function capUsd(): number {
  const v = Number(process.env.LLM_DAILY_BUDGET_USD)
  return Number.isFinite(v) && v > 0 ? v : 0.5
}

async function jobsSection(db: SystemDb): Promise<AdminOverview['jobs']> {
  const spec = Object.entries(JOBS) as [string, { owner: string; cron?: string; tz?: string; note: string; description?: string }][]
  const empty = (name: string, s: (typeof spec)[number][1]): JobSummary => ({
    name, owner: s.owner, schedule: s.cron ? `${s.cron}${s.tz ? ` (${s.tz})` : ' (UTC)'}` : null, note: s.note, description: s.description ?? '',
    last24h: {}, active: 0, queued: 0, lastCompletedAt: null, lastFailedAt: null, lastError: null,
  })
  const byName = new Map(spec.map(([name, s]) => [name, empty(name, s)]))
  const unavailable = {
    available: false,
    note: 'No job queue found. Start the worker against this database: yarn workspace @broke-agent/scheduler worker',
    queues: [...byName.values()],
  }
  // Probe + reads must never 500 the whole admin page (prod often has no pgboss yet).
  try {
    const exists = await rows(db, sql`select to_regclass('pgboss.job')::text as t`)
    if (!exists[0]?.t) return unavailable
    const counts = await rows(db, sql`
      select name, state::text as state, count(*)::int as n
      from pgboss.job where created_on > now() - interval '24 hours'
      group by name, state`)
    const live = await rows(db, sql`
      select name,
        count(*) filter (where state = 'active')::int as active,
        count(*) filter (where state in ('created', 'retry'))::int as queued,
        max(completed_on) filter (where state = 'completed') as last_completed
      from pgboss.job group by name`)
    const failures = await rows(db, sql`
      select distinct on (name) name, completed_on, output
      from pgboss.job where state = 'failed'
      order by name, completed_on desc nulls last`)
    const ensure = (name: string) => {
      if (!byName.has(name)) byName.set(name, { ...empty(name, { owner: 'other', note: '', description: 'Not in the job table: a queue left from older code.' }), schedule: null })
      return byName.get(name)!
    }
    for (const r of counts) ensure(String(r.name)).last24h[String(r.state)] = num(r.n)
    for (const r of live) {
      const j = ensure(String(r.name))
      j.active = num(r.active); j.queued = num(r.queued); j.lastCompletedAt = iso(r.last_completed)
    }
    for (const r of failures) {
      const j = ensure(String(r.name))
      j.lastFailedAt = iso(r.completed_on)
      const out = r.output as { message?: string; error?: string } | string | null
      j.lastError = typeof out === 'string' ? out : (out?.message ?? out?.error ?? (out ? JSON.stringify(out) : null))
      if (j.lastError) j.lastError = j.lastError.slice(0, 400)
    }
    const started = await rows(db, sql`select max(started_on) as t from pgboss.job`)
    return { available: true, lastStartedAt: iso(started[0]?.t), queues: [...byName.values()] }
  } catch {
    return unavailable
  }
}

export async function adminOverview(db: SystemDb, now = new Date()): Promise<AdminOverview> {
  missingTables = new Set()
  const day = now.toISOString().slice(0, 10)
  const since24 = new Date(now.getTime() - 24 * 3600_000).toISOString()
  const since48 = new Date(now.getTime() - 48 * 3600_000).toISOString()
  const since1h = new Date(now.getTime() - 3600_000).toISOString()

  const [jobs, runRows, news, pending, analysed, collectors, clusters, lastNews, research, marks, scores, intents, bucketRows, books, llm, llmByTask, apiUsage, failedHour, gas] = await Promise.all([
    jobsSection(db),
    rows(db, sql`select id, job, key, status, started_at, finished_at, error, stats from runs order by started_at desc limit 40`),
    one(db, sql`select max(fetched_at) as last, count(*) filter (where fetched_at > ${since24})::int as n from raw_items`),
    one(db, sql`select count(*)::int as n from raw_items r where r.fetched_at > ${since48}
      and not exists (select 1 from cluster_items c where c.item_id = r.id)`),
    rows(db, sql`select status, count(*)::int as n, count(*) filter (where injection_flag)::int as inj
      from cluster_items where analysed_at > ${since24} group by status`),
    rows(db, sql`select collector, updated_at from collector_cursors order by collector`),
    one(db, sql`select count(*)::int as n from claim_clusters where updated_at > ${since48}`),
    one(db, sql`select max(created_at) as last from news_scores`),
    one(db, sql`select (select max(date) from prices) as price_date,
      (select max(date) from research_signals) as signal_date,
      (select count(*)::int from research_signals where date = (select max(date) from research_signals)) as signals`),
    one(db, sql`select max(slot) as last,
      count(*) filter (where stale and slot = (select max(slot) from token_marks))::int as stale,
      count(*) filter (where slot = (select max(slot) from token_marks))::int as on_slot
      from token_marks`),
    rows(db, sql`select action, count(*)::int as n, max(as_of) as last from stock_scores
      where as_of > ${since24} group by action`),
    rows(db, sql`select state, count(*)::int as n, max(created_at) as last from order_intents group by state`),
    rows(db, sql`select status, count(*)::int as n from buckets group by status`),
    one(db, sql`select count(*)::int as n from wallet_books`),
    one(db, sql`select coalesce(sum(cost_micro_usd), 0)::text as micro, count(*)::int as calls,
      count(*) filter (where cache_hit)::int as cache_hits,
      count(*) filter (where error_kind is not null)::int as errors,
      count(*) filter (where cost_source = 'unpriced')::int as unpriced
      from llm_calls where at >= ${`${day}T00:00:00.000Z`}`),
    rows(db, sql`select task, count(*)::int as calls, coalesce(sum(cost_micro_usd), 0)::text as micro
      from llm_calls where at >= ${`${day}T00:00:00.000Z`} group by task order by task`),
    rows(db, sql`select source, count from api_usage where day = ${day} order by source`),
    one(db, sql`select count(*)::int as n from order_intents where state = 'failed' and updated_at > ${since1h}`),
    readSpenderGas().catch(() => null),
  ])

  const lastScoreAt = scores.reduce<string | null>((m, r) => {
    const t = iso(r.last); return t && (!m || t > m) ? t : m
  }, null)
  const lastIntentAt = intents.reduce<string | null>((m, r) => {
    const t = iso(r.last); return t && (!m || t > m) ? t : m
  }, null)

  const overview: AdminOverview = {
    generatedAt: now.toISOString(),
    jobs,
    runs: runRows.map((r) => {
      const startedAt = iso(r.started_at)!
      const finishedAt = iso(r.finished_at)
      return {
        id: String(r.id), job: String(r.job), key: String(r.key), status: String(r.status), startedAt, finishedAt,
        durationSec: finishedAt ? Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000) : null,
        error: (r.error as string | null) ?? null, stats: r.stats ?? null,
      }
    }),
    pipeline: {
      news: {
        lastFetchedAt: iso(news.last), fetched24h: num(news.n), pendingAnalysis: num(pending.n),
        analysed24h: Object.fromEntries(analysed.map((r) => [String(r.status), num(r.n)])),
        injectionFlags24h: analysed.reduce((s, r) => s + num(r.inj), 0),
        liveClusters: num(clusters.n), lastNewsScoreAt: iso(lastNews.last),
        collectors: collectors.map((r) => {
          const updatedAt = iso(r.updated_at)!
          return { collector: String(r.collector), updatedAt, ageMin: ageMinutes(updatedAt, now) }
        }),
      },
      research: {
        lastPriceDate: (research.price_date as string | null) ?? null, lastSignalDate: (research.signal_date as string | null) ?? null,
        signalsOnLastDate: num(research.signals), lastMarkAt: iso(marks.last), staleMarks: num(marks.stale), marksOnLastSlot: num(marks.on_slot),
      },
      decisions: { lastScoreAt, scores24h: Object.fromEntries(scores.map((r) => [String(r.action), num(r.n)])) },
    },
    trading: {
      intentsByState: Object.fromEntries(intents.map((r) => [String(r.state), num(r.n)])), lastIntentAt,
      buckets: Object.fromEntries(bucketRows.map((r) => [String(r.status), num(r.n)])), walletBooks: num(books.n),
      failedLastHour: num(failedHour.n),
      gas: gas && {
        address: gas.address, balanceEth: gas.balanceEth, tradesLeft: gas.tradesLeft,
        empty: gas.empty, low: gas.low, ...(gas.error ? { error: gas.error } : {}),
      },
    },
    spend: {
      llm: {
        todayUsd: num(llm.micro) / 1e6, capUsd: capUsd(), calls: num(llm.calls), cacheHits: num(llm.cache_hits),
        errors: num(llm.errors), unpriced: num(llm.unpriced),
        byTask: llmByTask.map((r) => ({ task: String(r.task), calls: num(r.calls), usd: num(r.micro) / 1e6 })),
      },
      apiUsage: apiUsage.map((r) => ({ source: String(r.source), count: num(r.count) })),
    },
    warnings: [],
  }
  overview.warnings = warningsFor(overview, now)
  if (missingTables.size) {
    overview.warnings.unshift(`The database is missing tables (${[...missingTables].join(', ')}). Run: yarn workspace @broke-agent/db db:migrate`)
  }
  return overview
}

/** Problems worth a look, in plain language. Thresholds follow each job's schedule. */
export function warningsFor(o: AdminOverview, now: Date): string[] {
  const w: string[] = []
  const gas = o.trading.gas
  if (gas && !gas.address) w.push('No server wallet is set (SPENDER_PRIVATE_KEY), so approved trades cannot be sent.')
  else if (gas?.empty) w.push(`The server wallet ${gas.address} has ${Number(gas.balanceEth).toFixed(5)} ETH, not enough gas for one trade: trading is paused with GAS_LOW. Send ETH on Base to top it up.`)
  else if (gas?.low) w.push(`The server wallet ${gas.address} has gas for about ${gas.tradesLeft} more trades (alert below ${GAS_ALERT_TRADES}). Top it up with ETH on Base.`)
  if (o.trading.failedLastHour >= 3) w.push(`${o.trading.failedLastHour} trades failed in the last hour: check the trade logs (scope "trade") for their codes.`)
  const age = (at: string | null) => ageMinutes(at, now)
  if (!o.jobs.available) w.push('The worker has never run against this database, so no scheduled jobs are running.')
  else {
    const idle = age(o.jobs.lastStartedAt ?? null)
    if (idle === null || idle > 20) w.push(`The worker looks stopped: no job has started for ${idle === null ? 'a long time' : `${idle} minutes`}.`)
  }
  for (const j of o.jobs.queues) {
    const failed = j.last24h.failed ?? 0
    if (failed) w.push(`${j.name}: ${failed} failed in the last 24h${j.lastError ? ` (last error: ${j.lastError.slice(0, 120)})` : ''}.`)
  }
  for (const r of o.runs.filter((r) => r.status === 'running')) {
    const mins = age(r.startedAt)
    if (mins !== null && mins > 30) w.push(`${r.job} (${r.key}) has been running for ${mins} minutes.`)
  }
  const fetchedAge = age(o.pipeline.news.lastFetchedAt)
  if (o.jobs.available && (fetchedAge === null || fetchedAge > 60)) w.push('No new news stored in the last hour: check news.collect and the collector keys.')
  if (o.pipeline.news.pendingAnalysis > 100) w.push(`${o.pipeline.news.pendingAnalysis} news items are waiting for analysis.`)
  if (o.pipeline.news.injectionFlags24h) w.push(`${o.pipeline.news.injectionFlags24h} articles were flagged for prompt injection in the last 24h.`)
  const markAge = age(o.pipeline.research.lastMarkAt)
  if (o.jobs.available && (markAge === null || markAge > 45)) w.push('No price mark in the last 45 minutes: check prices.watch.')
  if (o.pipeline.research.staleMarks) w.push(`${o.pipeline.research.staleMarks} tokens have a stale price in the latest slot.`)
  const { todayUsd, capUsd: cap, errors } = o.spend.llm
  if (todayUsd >= cap) w.push(`LLM budget used up for today ($${todayUsd.toFixed(2)} of $${cap.toFixed(2)}): analysis is paused until tomorrow.`)
  else if (todayUsd >= cap * 0.8) w.push(`LLM spend is at ${Math.round((todayUsd / cap) * 100)}% of today's $${cap.toFixed(2)} cap.`)
  if (errors) w.push(`${errors} LLM calls failed today.`)
  if (o.trading.intentsByState.failed) w.push(`${o.trading.intentsByState.failed} order intents have failed.`)
  return w
}

/**
 * drizzle wraps every database error as "Failed query: <sql>", which hides why it
 * failed. Show the underlying reason, with a hint for the usual connection problems.
 */
export function describeDbError(err: unknown): string {
  const e = err as { message?: string; code?: string; cause?: { message?: string; code?: string } }
  const code = e.cause?.code ?? e.code
  const reason = e.cause?.message || e.message || String(err)
  const hints: Record<string, string> = {
    ECONNREFUSED: 'the database refused the connection. Is POSTGRES_URL pointing at localhost?',
    ENOTFOUND: 'the database host was not found. Check the host in POSTGRES_URL.',
    ETIMEDOUT: 'the database did not answer in time. Check the host and that it accepts outside connections.',
    '28P01': 'the database rejected the username or password in POSTGRES_URL.',
    '3D000': 'the database name in POSTGRES_URL does not exist.',
  }
  const hint = (code && hints[code]) || (/POSTGRES_URL is not set/.test(reason) ? 'POSTGRES_URL is not set for this deployment.' : /SSL|ssl/.test(reason) ? 'the database needs SSL: add ?sslmode=require to POSTGRES_URL.' : null)
  return `Database error${code ? ` (${code})` : ''}: ${reason}${hint ? `. Likely cause: ${hint}` : ''}`
}

function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

/** Latest trade events: problems only (warn + error), or every step. Newest first. */
async function listTradeEvents(level: 'all' | 'problems') {
  const db = getPgDb()
  const q = db.select().from(tradeEvents)
  const rows = await (level === 'all' ? q : q.where(inArray(tradeEvents.level, ['warn', 'error'])))
    .orderBy(desc(tradeEvents.at))
    .limit(200)
  return rows
}

export async function handleAdminApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult | null> {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (!path.startsWith('/api/admin')) return null
  const writable = path === '/api/admin/commands' || path === '/api/admin/db-delete' || path === '/api/admin/db-update'
  if (method !== 'GET' && !(writable && method === 'POST')) return json(405, { error: 'method not allowed' })

  const auth = await requireWalletAuth(headers ?? {})
  if ('error' in auth) return json(auth.status, { error: auth.error })
  if (!isAdminWallet(auth.address)) return json(403, { error: 'This wallet is not an admin', code: 'NOT_ADMIN' })

  if (path === '/api/admin/overview') {
    try {
      return json(200, { ok: true, ...(await adminOverview(getPgDb() as unknown as SystemDb)) })
    } catch (err) {
      return json(500, { error: describeDbError(err) })
    }
  }
  if (path.startsWith('/api/admin/db-')) {
    const db = getPgDb() as unknown as SystemDb
    try {
      if (path === '/api/admin/db-tables') return json(200, { ok: true, tables: await listTables(db) })
      if (path === '/api/admin/db-rows') {
        const n = (k: string) => (searchParams.get(k) ? Number(searchParams.get(k)) : undefined)
        return json(200, await tableRows(db, {
          table: searchParams.get('table') ?? '', page: n('page'), pageSize: n('pageSize'),
          q: searchParams.get('q') ?? undefined, sort: searchParams.get('sort') ?? undefined,
          dir: searchParams.get('dir') === 'asc' ? 'asc' : 'desc',
        }))
      }
      if (path === '/api/admin/db-row') {
        return json(200, await getRow(db, searchParams.get('table') ?? '', JSON.parse(searchParams.get('key') ?? '{}')))
      }
      let body: { table?: string; key?: Record<string, unknown>; values?: Record<string, unknown> }
      try { body = JSON.parse(bodyText || '{}') } catch { return json(400, { error: 'invalid JSON body' }) }
      if (!body.table || !body.key || typeof body.key !== 'object') return json(400, { error: 'table and key required' })
      if (path === '/api/admin/db-delete') return json(200, await deleteRow(db, auth.address, body.table, body.key))
      if (path === '/api/admin/db-update') return json(200, await updateRow(db, auth.address, body.table, body.key, body.values ?? {}))
      return json(404, { error: `unknown admin route ${path}` })
    } catch (err) {
      if (err instanceof AdminDbError) return json(err.status, { error: err.message })
      if (err instanceof SyntaxError) return json(400, { error: 'invalid key' })
      return json(500, { error: describeDbError(err) })
    }
  }
  if (path === '/api/admin/trades') {
    try {
      return json(200, { ok: true, trades: await listAdminTrades(getPgDb() as unknown as SystemDb) })
    } catch (err) {
      return json(500, { error: describeDbError(err) })
    }
  }
  if (path === '/api/admin/errors') {
    try {
      const level = searchParams.get('level') === 'all' ? 'all' : 'problems'
      return json(200, { ok: true, events: await listTradeEvents(level) })
    } catch (err) {
      return json(500, { error: describeDbError(err) })
    }
  }
  if (path === '/api/admin/commands') {
    const db = getPgDb() as unknown as SystemDb
    try {
      if (method === 'GET') return json(200, await listAdminCommands(db))
      let body: { command?: unknown; args?: unknown }
      try { body = JSON.parse(bodyText || '{}') } catch { return json(400, { error: 'invalid JSON body' }) }
      const res = await queueAdminCommand(db, auth.address, body)
      return json(res.status, res.body)
    } catch (err) {
      return json(500, { error: describeDbError(err) })
    }
  }
  return json(404, { error: `unknown admin route ${path}` })
}
