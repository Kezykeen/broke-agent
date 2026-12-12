import { fetchIndexSeries, isChartRange } from './series.ts'
import { fetchMarketBootstrap } from './bootstrap.ts'
import { fetchLatestFiling } from './edgar.ts'
import { MARKET_SYMBOLS } from './symbols.ts'
import {
  fetchYahooHistory,
  fetchYahooMetrics,
  fetchYahooQuote,
  fetchYahooQuotes,
} from './yahoo.ts'

export type MarketApiResult = {
  status: number
  body: unknown
}

function json(status: number, body: unknown): MarketApiResult {
  return { status, body }
}

/** Shared market-data router for Vite middleware and Vercel serverless. */
export async function handleMarketApi(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
): Promise<MarketApiResult> {
  if (method !== 'GET') return json(405, { error: 'method not allowed' })

  try {
    const path = pathname.replace(/\/+$/, '') || '/'

    if (path === '/api/market/health') {
      return json(200, {
        ok: true,
        service: 'broke-agent-market',
        asOf: new Date().toISOString(),
      })
    }

    if (path === '/api/market/bootstrap') {
      const symbols =
        searchParams.get('symbols')?.split(',').filter(Boolean) ?? [
          ...MARKET_SYMBOLS,
        ]
      const data = await fetchMarketBootstrap(symbols)
      return json(200, data)
    }

    if (path === '/api/market/quotes') {
      const symbols =
        searchParams.get('symbols')?.split(',').filter(Boolean) ?? [
          ...MARKET_SYMBOLS,
        ]
      const quotes = await fetchYahooQuotes(symbols)
      return json(200, { quotes, asOf: new Date().toISOString() })
    }

    if (path === '/api/market/quote') {
      const symbol = searchParams.get('symbol')
      if (!symbol) return json(400, { error: 'symbol required' })
      const quote = await fetchYahooQuote(symbol)
      return json(200, quote)
    }

    if (path === '/api/market/series') {
      const range = searchParams.get('range') ?? '6m'
      if (!isChartRange(range)) return json(400, { error: 'range must be 1d, 1w, 1m, 6m or 1y' })
      const symbols = (
        searchParams.get('symbols')?.split(',').filter(Boolean) ?? [...MARKET_SYMBOLS]
      ).slice(0, 25)
      return json(200, await fetchIndexSeries(symbols, range))
    }

    if (path === '/api/market/history') {
      const symbol = searchParams.get('symbol') ?? 'NVDA'
      const range = searchParams.get('range') ?? '6mo'
      const history = await fetchYahooHistory(symbol, range)
      return json(200, history)
    }

    if (path === '/api/market/metrics') {
      const symbol = searchParams.get('symbol') ?? 'NVDA'
      const metrics = await fetchYahooMetrics(symbol)
      return json(200, metrics)
    }

    if (path === '/api/market/filing') {
      const symbol = searchParams.get('symbol') ?? 'NVDA'
      const filing = await fetchLatestFiling(symbol)
      return json(200, filing)
    }

    return json(404, { error: `unknown market route ${path}` })
  } catch (err) {
    return json(502, {
      error: err instanceof Error ? err.message : 'market api failure',
    })
  }
}
