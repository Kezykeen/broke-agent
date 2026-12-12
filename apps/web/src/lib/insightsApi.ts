import type { ClaimCluster, NewsScore, StockScore } from '@broke-agent/contracts'
import { ApiError } from './apiClient'
import type { DecisionRow } from '@broke-agent/server/types'

export type NewsWatchItem = {
  companyId: string
  score: NewsScore[]
  clusters: ClaimCluster[]
}

export type ResearchSignalRow = {
  companyId: string
  date: string
  signalVersion: string
  R: number
  components: Record<string, number | null>
  metrics: Record<string, unknown>
  eventSensitivity: { claimType: string; relevance: number }[]
}

export type ScoresResponse = {
  ok: true
  bucketId: string
  scores: StockScore[]
  news: {
    companyId: string
    gate: number
    S: number
    E: number
    D: number
    runId: string
  }[]
}

async function readJson<T>(res: Response): Promise<T> {
  const raw = await res.text()
  const body = raw ? JSON.parse(raw) : {}
  if (!res.ok) throw new ApiError(res.status, body)
  return body as T
}

export async function fetchNewsWatch(
  symbols: string[],
): Promise<NewsWatchItem[]> {
  if (!symbols.length) return []
  const qs = new URLSearchParams({ symbols: symbols.join(',') })
  const res = await fetch(`/api/news/watch?${qs}`, {
    headers: { Accept: 'application/json' },
  })
  const body = await readJson<{ ok: true; items: NewsWatchItem[] }>(res)
  return body.items
}

export async function fetchResearchSignals(
  symbols: string[],
): Promise<ResearchSignalRow[]> {
  if (!symbols.length) return []
  const qs = new URLSearchParams({ symbols: symbols.join(',') })
  const res = await fetch(`/api/research/signals?${qs}`, {
    headers: { Accept: 'application/json' },
  })
  const body = await readJson<{ ok: true; signals: ResearchSignalRow[] }>(res)
  return body.signals
}

export async function fetchScores(
  userId: string,
  authHeaders: Record<string, string>,
): Promise<ScoresResponse> {
  const qs = new URLSearchParams({ userId })
  const res = await fetch(`/api/scores?${qs}`, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...authHeaders },
  })
  return readJson<ScoresResponse>(res)
}

/** GET /api/scores/decisions: every decision for the user's plans, holds included. */
export async function fetchDecisions(
  userId: string,
  authHeaders: Record<string, string>,
  limit = 60,
): Promise<DecisionRow[]> {
  const qs = new URLSearchParams({ userId, limit: String(limit) })
  const res = await fetch(`/api/scores/decisions?${qs}`, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...authHeaders },
  })
  const body = await readJson<{ ok: true; decisions: DecisionRow[] }>(res)
  return body.decisions
}
