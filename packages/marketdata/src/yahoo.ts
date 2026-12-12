import { companyForSymbol } from './symbols.ts'
import type { HistorySeries, LiveQuote, ResearchMetrics } from './types.ts'

const UA =
  'BrokeAgent/0.1 (https://github.com/broke-agent; market-data; contact@broke.agent)'

type YahooTradingWindow = {
  start?: number
  end?: number
}

type YahooChartResponse = {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string
        currency?: string
        regularMarketPrice?: number
        chartPreviousClose?: number
        previousClose?: number
        regularMarketDayHigh?: number
        regularMarketDayLow?: number
        regularMarketVolume?: number
        fiftyTwoWeekHigh?: number
        fiftyTwoWeekLow?: number
        instrumentType?: string
        marketState?: string
        regularMarketTime?: number
        currentTradingPeriod?: {
          pre?: YahooTradingWindow
          regular?: YahooTradingWindow
          post?: YahooTradingWindow
        }
      }
      timestamp?: number[]
      indicators?: {
        quote?: Array<{ close?: Array<number | null> }>
      }
    }>
    error?: { description?: string } | null
  }
}

/** Chart meta often omits marketState — derive from session windows. */
function marketStateFromMeta(
  meta: NonNullable<
    NonNullable<YahooChartResponse['chart']>['result']
  >[number]['meta'],
): string {
  const raw = meta?.marketState?.trim()
  if (raw && raw.toUpperCase() !== 'UNKNOWN') return raw.toUpperCase()

  const period = meta?.currentTradingPeriod
  if (!period) return 'CLOSED'

  const now = Math.floor(Date.now() / 1000)
  const inWindow = (w?: YahooTradingWindow) =>
    w?.start != null &&
    w.end != null &&
    now >= w.start &&
    now < w.end

  if (inWindow(period.regular)) return 'REGULAR'
  if (inWindow(period.pre)) return 'PRE'
  if (inWindow(period.post)) return 'POST'
  return 'CLOSED'
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms))
}

async function fetchChart(symbol: string, range = '1d', interval = '1m') {
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  )
  url.searchParams.set('range', range)
  url.searchParams.set('interval', interval)
  url.searchParams.set('includePrePost', 'false')

  let lastErr: Error | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
        },
      })
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`yahoo ${symbol} HTTP ${res.status}`)
      }
      if (!res.ok) {
        throw new Error(`yahoo ${symbol} HTTP ${res.status}`)
      }
      const body = (await res.json()) as YahooChartResponse
      if (body.chart?.error) {
        throw new Error(
          body.chart.error.description ?? `yahoo error for ${symbol}`,
        )
      }
      const result = body.chart?.result?.[0]
      if (!result?.meta) throw new Error(`yahoo empty chart for ${symbol}`)
      return result
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err))
      if (attempt < 2) await sleep(200 * 2 ** attempt)
    }
  }
  throw lastErr ?? new Error(`yahoo ${symbol} failed`)
}

export async function fetchYahooQuote(symbol: string): Promise<LiveQuote> {
  const result = await fetchChart(symbol, '1d', '5m')
  const meta = result.meta!
  const price = meta.regularMarketPrice
  if (price == null || !Number.isFinite(price)) {
    throw new Error(`yahoo missing price for ${symbol}`)
  }
  const previousClose =
    meta.chartPreviousClose ?? meta.previousClose ?? price
  const changePct =
    previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0
  const asOf = meta.regularMarketTime
    ? new Date(meta.regularMarketTime * 1000).toISOString()
    : new Date().toISOString()

  return {
    symbol: meta.symbol ?? symbol.toUpperCase(),
    companyId: companyForSymbol(symbol),
    price,
    previousClose,
    changePct,
    currency: meta.currency ?? 'USD',
    marketState: marketStateFromMeta(meta),
    asOf,
    source: 'yahoo',
  }
}

export async function fetchYahooQuotes(symbols: string[]): Promise<LiveQuote[]> {
  const settled = await Promise.allSettled(symbols.map((s) => fetchYahooQuote(s)))
  const quotes: LiveQuote[] = []
  for (const item of settled) {
    if (item.status === 'fulfilled') quotes.push(item.value)
  }
  if (quotes.length === 0) {
    throw new Error('yahoo returned no quotes')
  }
  return quotes
}

export async function fetchYahooHistory(
  symbol: string,
  range = '6mo',
): Promise<HistorySeries> {
  const result = await fetchChart(symbol, range, '1d')
  const timestamps = result.timestamp ?? []
  const closes = result.indicators?.quote?.[0]?.close ?? []
  const points = timestamps
    .map((ts, i) => {
      const close = closes[i]
      if (close == null || !Number.isFinite(close)) return null
      return {
        t: new Date(ts * 1000).toISOString().slice(0, 10),
        close,
      }
    })
    .filter((p): p is { t: string; close: number } => p != null)

  return {
    symbol: symbol.toUpperCase(),
    points,
    source: 'yahoo',
  }
}

export async function fetchYahooMetrics(symbol: string): Promise<ResearchMetrics> {
  const result = await fetchChart(symbol, '5d', '1d')
  const meta = result.meta!
  const price = meta.regularMarketPrice
  if (price == null) throw new Error(`yahoo missing metrics price for ${symbol}`)
  const previousClose =
    meta.chartPreviousClose ?? meta.previousClose ?? price
  const changePct =
    previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0

  return {
    symbol: meta.symbol ?? symbol.toUpperCase(),
    price,
    previousClose,
    changePct,
    dayHigh: meta.regularMarketDayHigh ?? null,
    dayLow: meta.regularMarketDayLow ?? null,
    volume: meta.regularMarketVolume ?? null,
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? null,
    asOf: meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString(),
    source: 'yahoo',
  }
}

/**
 * Closing prices over a range at a chosen spacing (e.g. 1d range every 5m),
 * with full timestamps so intraday points stay distinct. Used by the
 * Overview chart's timeline buttons; fetchYahooHistory stays daily-only.
 */
export async function fetchYahooSeries(
  symbol: string,
  range: string,
  interval: string,
): Promise<{ symbol: string; points: { t: number; close: number }[]; marketState: string }> {
  const result = await fetchChart(symbol, range, interval)
  const timestamps = result.timestamp ?? []
  const closes = result.indicators?.quote?.[0]?.close ?? []
  const points: { t: number; close: number }[] = []
  timestamps.forEach((ts, i) => {
    const close = closes[i]
    if (close != null && Number.isFinite(close)) points.push({ t: ts * 1000, close })
  })
  return { symbol: symbol.toUpperCase(), points, marketState: marketStateFromMeta(result.meta) }
}
