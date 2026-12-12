import type {
  ChartRange,
  FilingHit,
  IndexSeries,
  LiveQuote,
  MarketBootstrap,
  ResearchMetrics,
} from '@broke-agent/marketdata'
import { apiFetch } from './apiClient'

export type BootstrapResponse = MarketBootstrap & {
  series: { month: string; value: number }[]
}

export function fetchMarketBootstrap(symbols?: string[]) {
  const q = symbols?.length ? `?symbols=${symbols.join(',')}` : ''
  return apiFetch<BootstrapResponse>(`/api/market/bootstrap${q}`)
}

export function fetchMarketQuotes(symbols?: string[]) {
  const q = symbols?.length ? `?symbols=${symbols.join(',')}` : ''
  return apiFetch<{ quotes: LiveQuote[]; asOf: string }>(
    `/api/market/quotes${q}`,
  )
}

export function fetchMarketQuote(symbol: string) {
  return apiFetch<LiveQuote>(
    `/api/market/quote?symbol=${encodeURIComponent(symbol)}`,
  )
}

export function fetchMarketMetrics(symbol: string) {
  return apiFetch<ResearchMetrics>(
    `/api/market/metrics?symbol=${encodeURIComponent(symbol)}`,
  )
}

export function fetchMarketFiling(symbol: string) {
  return apiFetch<FilingHit>(
    `/api/market/filing?symbol=${encodeURIComponent(symbol)}`,
  )
}

export function fetchMarketHealth() {
  return apiFetch<{ ok: boolean; service: string; asOf: string }>(
    '/api/market/health',
  )
}

/** Equal-weight price index for the Overview chart over one timeline range. */
export function fetchMarketSeries(symbols: string[], range: ChartRange) {
  return apiFetch<IndexSeries>(
    `/api/market/series?range=${range}&symbols=${symbols.map(encodeURIComponent).join(',')}`,
  )
}
