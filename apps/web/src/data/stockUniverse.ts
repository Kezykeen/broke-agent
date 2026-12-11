/**
 * The 20 tokenized stocks on Base the agent can listen on, in rank order.
 * Settings picks from this catalog only.
 * 1-13 have a Chainlink NAV feed (tradable); 14-20 have no NAV feed yet and are
 * tradable only if the team allows an off-chain reference price.
 * The 10 marked `featured` are highlighted and listed first; the rest keep rank order after them.
 * SPCX and ANT are private companies: no public price history, so no live quote or research score.
 */
export type StockUniverseEntry = {
  ticker: string
  name: string
  sector: string
  /** Highlighted in Settings and listed first. */
  featured?: boolean
}

export const STOCK_UNIVERSE: StockUniverseEntry[] = [
  { ticker: 'NVDA', name: 'NVIDIA', sector: 'Technology', featured: true },
  { ticker: 'MSFT', name: 'Microsoft', sector: 'Technology', featured: true },
  { ticker: 'AAPL', name: 'Apple', sector: 'Technology', featured: true },
  { ticker: 'GOOGL', name: 'Alphabet', sector: 'Technology', featured: true },
  { ticker: 'AMZN', name: 'Amazon', sector: 'Consumer', featured: true },
  { ticker: 'META', name: 'Meta Platforms', sector: 'Technology', featured: true },
  { ticker: 'SPCX', name: 'SpaceX', sector: 'Industrials', featured: true },
  { ticker: 'TSLA', name: 'Tesla', sector: 'Consumer', featured: true },
  { ticker: 'ANT', name: 'Anthropic', sector: 'Technology' },
  { ticker: 'INTC', name: 'Intel', sector: 'Technology' },
  { ticker: 'SNDK', name: 'Sandisk', sector: 'Technology', featured: true },
  { ticker: 'MSTR', name: 'Strategy', sector: 'Technology', featured: true },
  { ticker: 'CRCL', name: 'Circle', sector: 'Financials' },
  { ticker: 'AVGO', name: 'Broadcom', sector: 'Technology' },
  { ticker: 'BRK.B', name: 'Berkshire Hathaway', sector: 'Financials' },
  { ticker: 'LLY', name: 'Eli Lilly', sector: 'Healthcare' },
  { ticker: 'ORCL', name: 'Oracle', sector: 'Technology' },
  { ticker: 'PLTR', name: 'Palantir', sector: 'Technology' },
  { ticker: 'NFLX', name: 'Netflix', sector: 'Communication' },
  { ticker: 'AMD', name: 'AMD', sector: 'Technology' },
]

/** Featured first, then the rest; each group keeps rank order. */
export const STOCK_UNIVERSE_SORTED: StockUniverseEntry[] = [
  ...STOCK_UNIVERSE.filter((s) => s.featured),
  ...STOCK_UNIVERSE.filter((s) => !s.featured),
]

export const FEATURED_COUNT = STOCK_UNIVERSE.filter((s) => s.featured).length

export const STOCK_SECTORS = [
  ...new Set(STOCK_UNIVERSE.map((s) => s.sector)),
].sort()

export function stockByTicker(ticker: string): StockUniverseEntry | undefined {
  const upper = ticker.trim().toUpperCase()
  return STOCK_UNIVERSE.find((s) => s.ticker === upper)
}

export function companyIdForTicker(ticker: string): string {
  return ticker.trim().toUpperCase().toLowerCase().replace(/\./g, '-')
}
