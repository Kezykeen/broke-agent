import { createBucket } from '@broke-agent/contracts'
import { BudgetTracker, usdcToMicro } from '@broke-agent/x402'
import {
  DEFAULT_WATCHED_SYMBOLS,
  companyIdsForSymbols,
  normalizeWatchedSymbols,
} from '../data/companies'
import type { BookState } from '../providers/bookTypes'

function baseBookState(
  userId: string,
  watchedSymbols: string[],
): BookState {
  const bucket = createBucket({
    userId,
    name: 'Core book',
    usdcTotal: 0n,
    risk: 'balanced',
    automation: 'copilot',
    usdcCap: 0n,
    periodDays: 30,
    companyIds: companyIdsForSymbols(watchedSymbols),
  })

  if (watchedSymbols.length === 0) {
    // createBucket falls back to demo tickers when companyIds is empty — clear them
    bucket.allocations = []
    bucket.permission = {
      ...bucket.permission,
      tokenPermissions: [],
    }
  }

  bucket.status = 'paused'
  bucket.permission = {
    ...bucket.permission,
    usdcCap: 0n,
    expires: new Date(0).toISOString(),
    hash: 'pending_onchain',
  }

  const budget = new BudgetTracker(0n, 0n)

  return {
    userId,
    buckets: [bucket],
    activeBucketId: bucket.id,
    bucket,
    intents: [],
    trades: [],
    receipts: [],
    scores: [],
    budget: budget.snapshot(),
    snapshot: {
      bucketId: bucket.id,
      usdcBalance: 0n,
      allowanceLeft: 0n,
      authorized: false,
      at: new Date().toISOString(),
    },
    priorities: [],
    capSpendOffsetByBucket: { [bucket.id]: 0n },
    capSpendOffset: 0n,
    spendByBucket: { [bucket.id]: null },
    spendPermission: null,
    watchedSymbols,
    quotes: [],
    chartSeries: [],
    filings: [],
    marketStatus: watchedSymbols.length ? 'loading' : 'idle',
    marketAsOf: null,
    marketError: null,
    lastSpendPayload: null,
  }
}

/**
 * Placeholder before /api/book/state resolves — empty so Settings never flash
 * wrong tickers, then swap to server data or defaultBookState.
 */
export function emptyBookState(userId: string): BookState {
  return baseBookState(userId, [])
}

/** First-time wallet book — default listen set so live prices can load. */
export function defaultBookState(userId: string): BookState {
  return baseBookState(
    userId,
    normalizeWatchedSymbols([...DEFAULT_WATCHED_SYMBOLS]),
  )
}

/** Build checklist from live book/wallet state — never hard-coded demo tasks. */
export function derivePriorities(input: {
  connected: boolean
  spendOnChain: boolean
  pendingApprovals: number
}): {
  id: string
  label: string
  done: boolean
  doneLabel: string
  href: 'plans' | 'approvals' | null
}[] {
  return [
    {
      id: 'connect',
      label: 'Connect wallet',
      doneLabel: 'Wallet connected',
      done: input.connected,
      href: null,
    },
    {
      id: 'spend',
      label: 'Activate spend in Plans',
      doneLabel: 'Spend limit active',
      done: input.spendOnChain,
      href: 'plans',
    },
    {
      id: 'approvals',
      label:
        input.pendingApprovals > 0
          ? `Review ${input.pendingApprovals} open approval${input.pendingApprovals === 1 ? '' : 's'}`
          : 'Review open approvals',
      doneLabel: 'No approvals waiting',
      done: input.pendingApprovals === 0,
      href: 'approvals',
    },
  ]
}

export function formatBookNav(usdc: bigint): string {
  const n = Number(usdc) / 1_000_000
  if (n <= 0) return '$0.00'
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`
  return `$${n.toFixed(2)}`
}

/** Keep createBucket's usdc helper available for mint with real caps. */
export { usdcToMicro }
