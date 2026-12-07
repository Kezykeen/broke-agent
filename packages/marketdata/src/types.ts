export type LiveQuote = {
  symbol: string
  companyId: string
  price: number
  previousClose: number
  changePct: number
  currency: string
  marketState: string
  asOf: string
  source: 'yahoo'
}

export type HistoryPoint = {
  t: string
  close: number
}

export type HistorySeries = {
  symbol: string
  points: HistoryPoint[]
  source: 'yahoo'
}

export type FilingHit = {
  symbol: string
  form: string
  filedAt: string
  accession: string
  title: string
  url: string
  source: 'sec-edgar'
}

export type ResearchMetrics = {
  symbol: string
  price: number
  previousClose: number
  changePct: number
  dayHigh: number | null
  dayLow: number | null
  volume: number | null
  fiftyTwoWeekHigh: number | null
  fiftyTwoWeekLow: number | null
  asOf: string
  source: 'yahoo'
}

export type MarketBootstrap = {
  quotes: LiveQuote[]
  chart: HistoryPoint[]
  filings: FilingHit[]
  asOf: string
}
