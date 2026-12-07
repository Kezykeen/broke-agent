import type { Company } from '@broke-agent/contracts'
import {
  STOCK_UNIVERSE,
  companyIdForTicker,
  stockByTicker,
} from './stockUniverse'

/** Default listen set until the wallet saves prefs on the server. */
export const DEFAULT_WATCHED_SYMBOLS = ['NVDA', 'AAPL', 'MSFT', 'META'] as const

/** Hard cap — quotes, chart, and bucket lines stay in one overview row. */
export const MAX_WATCHED_SYMBOLS = 5

/** Full selectable catalog derived from the stock universe. */
export const BOOK_COMPANIES: Company[] = STOCK_UNIVERSE.map((entry) => ({
  id: companyIdForTicker(entry.ticker),
  ticker: entry.ticker,
  isin: '',
  name: entry.name,
  aliases: [entry.name],
  tokenAddress: '',
  status: 'watch_only' as const,
}))

export function companyById(id: string): Company | undefined {
  return BOOK_COMPANIES.find((c) => c.id === id)
}

export function companyByTicker(ticker: string): Company | undefined {
  const upper = ticker.trim().toUpperCase()
  return BOOK_COMPANIES.find((c) => c.ticker === upper)
}

export function bookCompanyIds(): string[] {
  return BOOK_COMPANIES.map((c) => c.id)
}

export function normalizeSymbol(raw: string): string | null {
  const symbol = raw.trim().toUpperCase()
  // Only allow tickers that exist in the universe (no freeform adds)
  if (!stockByTicker(symbol)) return null
  return symbol
}

export function normalizeWatchedSymbols(
  symbols: readonly string[] | null | undefined,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const source =
    symbols && symbols.length > 0 ? symbols : DEFAULT_WATCHED_SYMBOLS
  for (const raw of source) {
    const symbol = normalizeSymbol(String(raw))
    if (!symbol || seen.has(symbol)) continue
    seen.add(symbol)
    out.push(symbol)
    if (out.length >= MAX_WATCHED_SYMBOLS) break
  }
  return out.length > 0 ? out : [...DEFAULT_WATCHED_SYMBOLS]
}

/** Map Yahoo tickers → book company ids. */
export function companyIdsForSymbols(symbols: readonly string[]): string[] {
  return normalizeWatchedSymbols(symbols).map((symbol) =>
    companyIdForTicker(symbol),
  )
}
