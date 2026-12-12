import { and, desc, eq, inArray } from 'drizzle-orm'
import { createNewsReadApi } from '@broke-agent/listening/read'
import { getPgDb, newsScores, researchSignals } from '@broke-agent/db/pg'
import {
  latestStockScoresForBucket,
  readBookRecord,
} from '@broke-agent/db'

/** Keep in sync with packages/research SIGNAL_VERSION — avoid importing research on Vercel. */
const SIGNAL_VERSION = 'R/1.0.0'
import { requireWalletAuth } from './walletSession.ts'
import { listDecisions } from './decisions.ts'
import { parseJson, stringifyJson } from './serialize.ts'
import type { ApiResult } from './types.ts'

function json(status: number, body: unknown): ApiResult {
  return { status, body: JSON.parse(stringifyJson(body)) }
}

function normalizeCompanyId(raw: string): string {
  return raw.trim().toLowerCase().replace(/\./g, '-')
}

function parseSymbols(searchParams: URLSearchParams): string[] {
  const raw =
    searchParams.get('symbols') ??
    searchParams.get('companyIds') ??
    searchParams.get('companyId') ??
    ''
  return [
    ...new Set(
      raw
        .split(',')
        .map((s) => normalizeCompanyId(s))
        .filter(Boolean),
    ),
  ].slice(0, 24)
}

/**
 * News, research signals, and decision scores for the dashboard.
 *
 * GET /api/news/stock/:companyId
 * GET /api/news/watch?symbols=nvda,aapl
 * GET /api/research/signals?symbols=nvda,aapl
 * GET /api/scores?userId=0x…   (wallet-auth; uses book bucket)
 */
export async function handleInsightsApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  _bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult | null> {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (
    !path.startsWith('/api/news') &&
    !path.startsWith('/api/research') &&
    !path.startsWith('/api/scores')
  ) {
    return null
  }
  if (method !== 'GET') return json(405, { error: 'method not allowed' })

  try {
    const db = getPgDb()
    const newsApi = createNewsReadApi(db)

    // /api/news/stock/:companyId
    const stockMatch = path.match(/^\/api\/news\/stock\/([^/]+)$/)
    if (stockMatch) {
      const companyId = normalizeCompanyId(decodeURIComponent(stockMatch[1]!))
      const payload = await newsApi.latestNewsForStock(companyId)
      return json(200, { ok: true, companyId, ...payload })
    }

    // /api/news/watch?symbols=
    if (path === '/api/news/watch') {
      const symbols = parseSymbols(searchParams)
      if (!symbols.length) {
        return json(400, { error: 'symbols required' })
      }
      const items = await Promise.all(
        symbols.map(async (companyId) => {
          const payload = await newsApi.latestNewsForStock(companyId)
          return { companyId, ...payload }
        }),
      )
      return json(200, { ok: true, items })
    }

    // /api/news/cluster/:id
    const clusterMatch = path.match(/^\/api\/news\/cluster\/([^/]+)$/)
    if (clusterMatch) {
      const id = decodeURIComponent(clusterMatch[1]!)
      const cluster = await newsApi.getCluster(id)
      if (!cluster) return json(404, { error: 'cluster not found', code: 'CLUSTER_NOT_FOUND' })
      return json(200, { ok: true, cluster })
    }

    // /api/research/signals?symbols=
    if (path === '/api/research/signals') {
      const symbols = parseSymbols(searchParams)
      if (!symbols.length) {
        return json(400, { error: 'symbols required' })
      }
      const rows = await db
        .select()
        .from(researchSignals)
        .where(
          and(
            inArray(researchSignals.companyId, symbols),
            eq(researchSignals.signalVersion, SIGNAL_VERSION),
          ),
        )
        .orderBy(desc(researchSignals.date))
        .limit(symbols.length * 3)

      // Latest per company
      const seen = new Set<string>()
      const signals = []
      for (const r of rows) {
        if (seen.has(r.companyId)) continue
        seen.add(r.companyId)
        signals.push({
          companyId: r.companyId,
          date: r.date,
          signalVersion: r.signalVersion,
          R: r.R,
          components: r.components,
          metrics: r.metrics,
          eventSensitivity: r.eventSensitivity,
        })
      }
      return json(200, { ok: true, signals })
    }

    // /api/scores/decisions — every decision for the user's plans, holds included
    if (path === '/api/scores/decisions') {
      const userId = (searchParams.get('userId') ?? '').toLowerCase()
      if (!userId || userId === 'anon') {
        return json(401, { error: 'Connect a wallet', code: 'AUTH' })
      }
      const auth = await requireWalletAuth(headers ?? {}, userId)
      if ('error' in auth) {
        return json(auth.status, { error: auth.error, code: 'AUTH' })
      }
      const limit = Number(searchParams.get('limit') ?? '60')
      const decisions = await listDecisions(userId, Number.isFinite(limit) ? limit : 60)
      return json(200, { ok: true, decisions })
    }

    // /api/scores — wallet book decision scores
    if (path === '/api/scores') {
      const userId = (searchParams.get('userId') ?? '').toLowerCase()
      if (!userId || userId === 'anon') {
        return json(401, { error: 'Connect a wallet', code: 'AUTH' })
      }
      const auth = await requireWalletAuth(headers ?? {}, userId)
      if ('error' in auth) {
        return json(auth.status, { error: auth.error, code: 'AUTH' })
      }

      const book = await readBookRecord(userId)
      if (!book) {
        return json(404, { error: 'book not found', code: 'BOOK_NOT_FOUND' })
      }
      const bucket = book.bucket as { id?: string } | null
      const bucketId = typeof bucket?.id === 'string' ? bucket.id : null
      if (!bucketId) {
        return json(200, { ok: true, scores: [], intents: [] })
      }

      const scores = await latestStockScoresForBucket(bucketId)

      // Also surface latest news_scores for watched symbols (S/E/D without full decide)
      const watched = (book.watchedSymbols ?? []).map(normalizeCompanyId).filter(Boolean)
      let news: { companyId: string; gate: number; S: number; E: number; D: number; runId: string }[] = []
      if (watched.length) {
        const newsRows = await db
          .select()
          .from(newsScores)
          .where(inArray(newsScores.companyId, watched))
          .orderBy(desc(newsScores.createdAt))
          .limit(watched.length * 3)
        const seen = new Set<string>()
        for (const n of newsRows) {
          const key = `${n.companyId}:${n.gate}`
          if (seen.has(key)) continue
          seen.add(key)
          news.push({
            companyId: n.companyId,
            gate: n.gate,
            S: n.S,
            E: n.E,
            D: n.D,
            runId: n.runId,
          })
        }
      }

      return json(200, { ok: true, bucketId, scores, news })
    }

    return json(404, { error: `unknown insights route ${path}` })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'insights unavailable'
    const missingPg =
      message.includes('POSTGRES_URL') || message.includes('ECONNREFUSED')
    return json(missingPg ? 503 : 500, {
      error: missingPg
        ? 'Database unavailable — set POSTGRES_URL'
        : message,
      code: missingPg ? 'DB_UNAVAILABLE' : 'INSIGHTS_ERROR',
    })
  }
}

/** @deprecated parse helper kept for tests */
export function _parseBody(text: string) {
  return parseJson(text)
}
