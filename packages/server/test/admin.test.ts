// Admin API: only allowlisted, signed wallets get in; the overview reads a real
// migrated database (PGlite) and turns problems into plain-language warnings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { privateKeyToAccount } from 'viem/accounts'
import { createTestDb } from '@broke-agent/db/pg/testing'
import { collectorCursors, llmCalls, orderIntents, rawItems, runs, type SystemDb } from '@broke-agent/db/pg'
import { adminOverview, describeDbError, handleAdminApi, warningsFor } from '../src/admin.ts'
import { ADMIN_WALLETS, isAdminWallet } from '../src/adminWallets.ts'
import { buildAuthMessage } from '../src/walletAuth.ts'

const admin = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const stranger = privateKeyToAccount('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')

async function signedHeaders(account: typeof admin) {
  const ts = Math.floor(Date.now() / 1000)
  const address = account.address.toLowerCase()
  const signature = await account.signMessage({ message: buildAuthMessage(address, ts) })
  return { 'x-broke-address': address, 'x-broke-timestamp': String(ts), 'x-broke-signature': signature }
}

describe('admin access', () => {
  beforeAll(() => { (ADMIN_WALLETS as string[]).push(admin.address) })     // checksummed on purpose
  afterAll(() => { (ADMIN_WALLETS as string[]).length = 0 })

  it('matches allowlisted wallets case-insensitively', () => {
    expect(isAdminWallet(admin.address.toLowerCase())).toBe(true)
    expect(isAdminWallet(stranger.address)).toBe(false)
    expect(isAdminWallet(undefined)).toBe(false)
  })

  it('rejects unsigned requests, and signed wallets that are not admins', async () => {
    const q = new URLSearchParams()
    expect((await handleAdminApi('GET', '/api/admin/overview', q, undefined, {}))!.status).toBe(401)
    const res = await handleAdminApi('GET', '/api/admin/overview', q, undefined, await signedHeaders(stranger))
    expect(res).toMatchObject({ status: 403, body: { code: 'NOT_ADMIN' } })
  })

  it('explains database errors instead of drizzle\'s bare "Failed query"', () => {
    const wrapped = Object.assign(new Error('Failed query: select 1'), { cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5434'), { code: 'ECONNREFUSED' }) })
    expect(describeDbError(wrapped)).toBe('Database error (ECONNREFUSED): connect ECONNREFUSED 127.0.0.1:5434. Likely cause: the database refused the connection. Is POSTGRES_URL pointing at localhost?')
    expect(describeDbError(new Error('POSTGRES_URL is not set (a postgres:// connection string)'))).toMatch(/not set for this deployment/)
  })

  it('ignores routes outside /api/admin and refuses writes', async () => {
    expect(await handleAdminApi('GET', '/api/news/watch', new URLSearchParams())).toBeNull()
    expect((await handleAdminApi('POST', '/api/admin/overview', new URLSearchParams()))!.status).toBe(405)
    expect((await handleAdminApi('POST', '/api/admin/db-tables', new URLSearchParams()))!.status).toBe(405)
  })

  it('keeps every admin route one level under /api/admin (the Vercel function only matches one segment)', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../src/admin.ts', import.meta.url), 'utf8')
    const routes = [...src.matchAll(/'\/api\/admin\/([^']+)'/g)].map((m) => m[1])
    expect(routes.length).toBeGreaterThan(3)
    expect(routes.filter((r) => r.includes('/'))).toEqual([])
  })
})

describe('admin overview', () => {
  let db: SystemDb
  let close: () => Promise<void>
  const NOW = new Date('2026-12-10T15:00:00Z')

  beforeAll(async () => {
    ({ db, close } = await createTestDb())
    await db.insert(runs).values([
      { id: 'r1', job: 'news.run', key: 'news:2026-12-10', status: 'done', startedAt: '2026-12-10T11:00:00Z', finishedAt: '2026-12-10T11:02:30Z', stats: { analysed: 4 } },
      { id: 'r2', job: 'decisions.run', key: 'decisions:2026-12-10', status: 'failed', startedAt: '2026-12-10T11:45:00Z', finishedAt: '2026-12-10T11:45:05Z', error: 'no research signal yet' },
    ])
    await db.insert(rawItems).values({
      id: 'i1', collector: 'finnhub', sourceId: 'reuters.com', externalId: 'x', url: 'https://reuters.com/x', canonicalUrl: 'https://reuters.com/x',
      publisher: 'Reuters', title: 'Nvidia beat', text: 'Nvidia beat', contentHash: 'h1', originGroupId: 'og_i1', companyIds: ['nvda'],
      publishedAt: '2026-12-10T14:00:00Z', fetchedAt: '2026-12-10T14:50:00Z',
    })
    await db.insert(collectorCursors).values({ collector: 'finnhub', cursor: '{}', updatedAt: '2026-12-10T14:50:00Z' })
    await db.insert(llmCalls).values([
      { runId: 'r1', task: 'tag_news', caller: 'listening', vendor: 'deepseek', model: 'deepseek-chat', attempts: 1, inputTokens: 1000, outputTokens: 100, costMicroUsd: 420_000n, costSource: 'estimated', cacheHit: false, durationMs: 900, at: '2026-12-10T11:00:01Z' },
      { runId: 'r1', task: 'tag_news', caller: 'listening', vendor: null, model: null, attempts: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0n, costSource: 'cache', cacheHit: true, durationMs: 1, at: '2026-12-10T11:00:02Z' },
      { runId: 'old', task: 'extract_claim', caller: 'listening', vendor: 'deepseek', model: 'deepseek-chat', attempts: 1, inputTokens: 1, outputTokens: 1, costMicroUsd: 999_000n, costSource: 'estimated', cacheHit: false, durationMs: 1, at: '2026-12-09T23:00:00Z' },
    ])
    await db.insert(orderIntents).values({
      key: 'k1', bucketId: 'b1', companyId: 'nvda', action: 'buy', usdcAmount: 11_000_000n, route: 'execute', stockScoreId: 's1',
      inputs: '{}', inputsHash: 'h', trace: [], state: 'failed', engineVersion: 'e1', runDate: '2026-12-10', createdAt: '2026-12-10T11:45:01Z', updatedAt: '2026-12-10T11:46:00Z',
    })
  })
  afterAll(async () => { await close() })

  it('summarises runs, the news flow, spend and fills', async () => {
    const o = await adminOverview(db, NOW)
    expect(o.runs.map((r) => [r.job, r.status, r.durationSec])).toEqual([['decisions.run', 'failed', 5], ['news.run', 'done', 150]])
    expect(o.runs[0].error).toBe('no research signal yet')
    expect(o.pipeline.news).toMatchObject({ fetched24h: 1, pendingAnalysis: 1, lastFetchedAt: '2026-12-10T14:50:00.000Z' })
    expect(o.pipeline.news.collectors).toEqual([{ collector: 'finnhub', updatedAt: '2026-12-10T14:50:00.000Z', ageMin: 10 }])
    // only today's calls count: $0.42 spent, the cache hit is free, yesterday's call is excluded
    expect(o.spend.llm).toMatchObject({ todayUsd: 0.42, capUsd: 0.5, calls: 2, cacheHits: 1 })
    expect(o.spend.llm.byTask).toEqual([{ task: 'tag_news', calls: 2, usd: 0.42 }])
    expect(o.trading.intentsByState).toEqual({ failed: 1 })
  })

  it('lists every scheduled queue, and says when the worker has never run', async () => {
    const o = await adminOverview(db, NOW)
    expect(o.jobs.available).toBe(false)                          // no pgboss schema in a fresh database
    expect(o.jobs.queues.map((q) => q.name)).toContain('news.collect')
    expect(o.jobs.queues.find((q) => q.name === 'trades.execute')!.schedule).toBe('35 9 * * 1-5 (America/New_York)')
    expect(o.warnings).toEqual(expect.arrayContaining([
      'The worker has never run against this database, so no scheduled jobs are running.',
      'LLM spend is at 84% of today\'s $0.50 cap.',
      '1 order intents have failed.',
    ]))
  })

  it('still loads when a migration is missing, and says which table', async () => {
    await db.execute(sql`drop table wallet_books`)
    const o = await adminOverview(db, NOW)
    expect(o.trading.walletBooks).toBe(0)
    expect(o.warnings[0]).toBe('The database is missing tables (wallet_books). Run: yarn workspace @broke-agent/db db:migrate')
  })

  it('warns about failed jobs, long runs, stale news and a spent budget', () => {
    const base = {
      generatedAt: NOW.toISOString(),
      jobs: { available: true, lastStartedAt: '2026-12-10T14:55:00Z', queues: [{ name: 'news.collect', owner: 'listening', schedule: null, note: '', last24h: { failed: 2 }, active: 0, queued: 0, lastCompletedAt: null, lastFailedAt: null, lastError: 'FINNHUB 429' }] },
      runs: [{ id: 'x', job: 'news.run', key: 'k', status: 'running', startedAt: '2026-12-10T14:00:00Z', finishedAt: null, durationSec: null, error: null, stats: null }],
      pipeline: {
        news: { lastFetchedAt: '2026-12-10T12:00:00Z', fetched24h: 0, pendingAnalysis: 0, analysed24h: {}, injectionFlags24h: 0, liveClusters: 0, lastNewsScoreAt: null, collectors: [] },
        research: { lastPriceDate: null, lastSignalDate: null, signalsOnLastDate: 0, lastMarkAt: '2026-12-10T14:45:00Z', staleMarks: 0, marksOnLastSlot: 5 },
        decisions: { lastScoreAt: null, scores24h: {} },
      },
      trading: { intentsByState: {}, lastIntentAt: null, buckets: {}, walletBooks: 0, failedLastHour: 0, gas: null },
      spend: { llm: { todayUsd: 0.5, capUsd: 0.5, calls: 10, cacheHits: 0, errors: 0, unpriced: 0, byTask: [] }, apiUsage: [] },
      warnings: [],
    }
    expect(warningsFor(base, NOW)).toEqual([
      'news.collect: 2 failed in the last 24h (last error: FINNHUB 429).',
      'news.run (k) has been running for 60 minutes.',
      'No new news stored in the last hour: check news.collect and the collector keys.',
      'LLM budget used up for today ($0.50 of $0.50): analysis is paused until tomorrow.',
    ])
    // the worker ran once but no job has started for 45 minutes: it has stopped
    const stopped = { ...base, jobs: { ...base.jobs, lastStartedAt: '2026-12-10T14:15:00Z' } }
    expect(warningsFor(stopped, NOW)).toContain('The worker looks stopped: no job has started for 45 minutes.')
  })
})
