import type { FilingHit } from './types.ts'

function secUserAgent(): string {
  try {
    // Node / Vite middleware / Vercel only — never assume `process` in the browser.
    const fromEnv =
      typeof process !== 'undefined' ? process.env?.SEC_USER_AGENT : undefined
    if (fromEnv?.trim()) return fromEnv.trim()
  } catch {
    /* ignore */
  }
  return 'BrokeAgent/0.1 (hackathon; market@broke.agent)'
}

const UA = secUserAgent()

type TickerMap = Record<string, { cik: number; title: string }>

let tickerCache: TickerMap | null = null
let tickerCachedAt = 0

async function loadTickers(): Promise<TickerMap> {
  const fresh = Date.now() - tickerCachedAt < 12 * 60 * 60 * 1000
  if (tickerCache && fresh) return tickerCache

  const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`sec tickers HTTP ${res.status}`)
  const raw = (await res.json()) as Record<
    string,
    { cik_str: string; ticker: string; title: string }
  >

  const map: TickerMap = {}
  for (const row of Object.values(raw)) {
    map[row.ticker.toUpperCase()] = {
      cik: Number(row.cik_str),
      title: row.title,
    }
  }
  tickerCache = map
  tickerCachedAt = Date.now()
  return map
}

type Submissions = {
  filings?: {
    recent?: {
      accessionNumber?: string[]
      filingDate?: string[]
      form?: string[]
      primaryDocument?: string[]
      primaryDocDescription?: string[]
    }
  }
}

export async function fetchLatestFiling(symbol: string): Promise<FilingHit> {
  const tickers = await loadTickers()
  const entry = tickers[symbol.toUpperCase()]
  if (!entry) throw new Error(`sec: unknown ticker ${symbol}`)

  const cik = String(entry.cik).padStart(10, '0')
  const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`sec submissions HTTP ${res.status}`)
  const body = (await res.json()) as Submissions
  const recent = body.filings?.recent
  if (!recent?.form?.length) throw new Error(`sec: no filings for ${symbol}`)

  const preferred = ['8-K', '10-Q', '10-K']
  let idx = recent.form.findIndex((f) => preferred.includes(f))
  if (idx < 0) idx = 0

  const accession = recent.accessionNumber?.[idx]
  const form = recent.form?.[idx] ?? 'FILING'
  const filedAt = recent.filingDate?.[idx] ?? new Date().toISOString().slice(0, 10)
  const doc = recent.primaryDocument?.[idx] ?? ''
  const title =
    recent.primaryDocDescription?.[idx] ||
    `${form} — ${entry.title}`

  if (!accession) throw new Error(`sec: missing accession for ${symbol}`)

  const accessionPath = accession.replace(/-/g, '')
  const url = doc
    ? `https://www.sec.gov/Archives/edgar/data/${entry.cik}/${accessionPath}/${doc}`
    : `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}`

  return {
    symbol: symbol.toUpperCase(),
    form,
    filedAt,
    accession,
    title,
    url,
    source: 'sec-edgar',
  }
}
