import { MARKET_SYMBOLS } from './symbols.ts'
import { fetchLatestFiling } from './edgar.ts'
import { portfolioSeriesFromHistory } from './portfolio.ts'
import {
  fetchYahooHistory,
  fetchYahooQuotes,
} from './yahoo.ts'
import type { HistoryPoint, MarketBootstrap } from './types.ts'

export async function fetchMarketBootstrap(
  symbols: string[] = [...MARKET_SYMBOLS],
): Promise<
  MarketBootstrap & {
    series: { month: string; value: number }[]
    navHintUsdc?: number
  }
> {
  const quotes = await fetchYahooQuotes(symbols)

  const histories = await Promise.all(
    symbols.map(async (symbol) => {
      try {
        return await fetchYahooHistory(symbol, '6mo')
      } catch {
        return { symbol, points: [] as HistoryPoint[], source: 'yahoo' as const }
      }
    }),
  )

  // Equal-weight Yahoo index ending at 100 — client scales to book NAV only when book > 0
  const series = portfolioSeriesFromHistory(histories)

  const filings = (
    await Promise.all(
      symbols.slice(0, 2).map(async (symbol) => {
        try {
          return await fetchLatestFiling(symbol)
        } catch {
          return null
        }
      }),
    )
  ).filter((f): f is NonNullable<typeof f> => f != null)

  const chart = histories[0]?.points ?? []

  return {
    quotes,
    chart,
    filings,
    series,
    asOf: new Date().toISOString(),
  }
}
