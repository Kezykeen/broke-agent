export type ApiResult = {
  status: number
  body: unknown
  headers?: Record<string, string>
}

export type WalletConfigResponse = {
  ok: true
  network: 'base-sepolia' | 'base'
  chainId: number
  usdc: `0x${string}`
  spender: `0x${string}` | null
  spenderConfigured: boolean
  paymasterUrl: string | null
  asOf: string
}

export type X402StatusResponse = {
  ok: true
  facilitator: 'cdp' | 'unavailable'
  network: 'base-sepolia' | 'base'
  environment: 'development' | 'production'
  configured: boolean
  message: string
  asOf: string
}

export type X402PayKind = 'quote' | 'filing' | 'metrics' | 'cast'

export type X402PayRequest = {
  kind: X402PayKind
  symbol?: string
  payer: string
  runId: string
  purpose: 'listening' | 'research'
  maxPriceMicro: string
  /** Client budget remaining (micro-USDC) — server refuses if price exceeds it */
  budgetRemainingMicro: string
}

export type X402PayResponse = {
  ok: true
  kind: X402PayKind
  priceMicro: string
  settlement: 'cdp' | 'offchain-budget'
  receipt: {
    id: string
    runId: string
    payer: string
    url: string
    amount: string
    txHash: string
    purpose: 'listening' | 'research'
  }
  payload: unknown
  asOf: string
}

/** GET /api/admin/overview (see admin.ts). Shared with the web app. */
export interface JobSummary {
  name: string
  owner: string
  schedule: string | null
  note: string
  description: string
  last24h: Record<string, number>
  active: number
  queued: number
  lastCompletedAt: string | null
  lastFailedAt: string | null
  lastError: string | null
}

export interface AdminOverview {
  generatedAt: string
  /** lastStartedAt: when any job last started; the worker is alive if this is recent (news.collect runs every 10 min). */
  jobs: { available: boolean; note?: string; lastStartedAt?: string | null; queues: JobSummary[] }
  runs: { id: string; job: string; key: string; status: string; startedAt: string; finishedAt: string | null; durationSec: number | null; error: string | null; stats: unknown }[]
  pipeline: {
    news: {
      lastFetchedAt: string | null; fetched24h: number; pendingAnalysis: number
      analysed24h: Record<string, number>; injectionFlags24h: number
      liveClusters: number; lastNewsScoreAt: string | null
      collectors: { collector: string; updatedAt: string; ageMin: number | null }[]
    }
    research: { lastPriceDate: string | null; lastSignalDate: string | null; signalsOnLastDate: number; lastMarkAt: string | null; staleMarks: number; marksOnLastSlot: number }
    decisions: { lastScoreAt: string | null; scores24h: Record<string, number> }
  }
  trading: {
    intentsByState: Record<string, number>; lastIntentAt: string | null
    buckets: Record<string, number>; walletBooks: number
    /** Trades that failed in the last hour (three or more raises a warning). */
    failedLastHour: number
    /** The server wallet that pays gas today (Gas option A). */
    gas: {
      address: string | null; balanceEth: string; tradesLeft: number
      empty: boolean; low: boolean; error?: string
    } | null
  }
  spend: {
    llm: { todayUsd: number; capUsd: number; calls: number; cacheHits: number; errors: number; unpriced: number; byTask: { task: string; calls: number; usd: number }[] }
    apiUsage: { source: string; count: number }[]
  }
  warnings: string[]
}

// Decisions page: GET /api/scores/decisions (packages/server/src/decisions.ts)
export interface DecisionNews {
  id: string
  claim: string
  direction: number
  validity: number
  sources: { publisher: string; url: string; tier: number; publishedAt: string }[]
}

export interface DecisionRow {
  id: string
  companyId: string
  bucketId: string
  planName: string
  asOf: string
  action: 'buy' | 'sell' | 'hold'
  gate: number
  S: number
  E: number
  D: number
  R: number
  F: number
  trace: import('@broke-agent/contracts').TraceStep[]
  /** The buy or sell this decision created, with where it got to. Null for holds. */
  intent: {
    key: string
    state: string
    route: 'suggest' | 'execute'
    usdcAmount: string | null
    reason: string | null
    trace: string[]
  } | null
  news: DecisionNews[]
}

