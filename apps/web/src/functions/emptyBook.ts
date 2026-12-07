import { createBucket } from '@broke-agent/contracts'
import { BudgetTracker, usdcToMicro } from '@broke-agent/x402'
import {
  companyIdsForSymbols,
  DEFAULT_WATCHED_SYMBOLS,
} from '../data/companies'
import type { BookState } from '../providers/bookTypes'

/** Empty production book — no seeded NAV, scores, intents, or budget. */
export function emptyBookState(userId: string): BookState {
  const watchedSymbols = [...DEFAULT_WATCHED_SYMBOLS]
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

  // Unauthorized until on-chain renew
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
    capSpendOffset: 0n,
    spendPermission: null,
    watchedSymbols,
    quotes: [],
    chartSeries: [],
    filings: [],
    marketStatus: 'idle',
    marketAsOf: null,
    marketError: null,
    lastSpendPayload: null,
  }
}

/** Build checklist from live book/wallet state — never hard-coded demo tasks. */
export function derivePriorities(input: {
  connected: boolean
  spendOnChain: boolean
  budgetRemaining: bigint
  pendingApprovals: number
}): { id: string; label: string; done: boolean }[] {
  return [
    {
      id: 'connect',
      label: 'Connect Base Account',
      done: input.connected,
    },
    {
      id: 'spend',
      label: 'Renew on-chain spend permission',
      done: input.spendOnChain,
    },
    {
      id: 'budget',
      label: 'Fund data budget',
      done: input.budgetRemaining > 0n,
    },
    {
      id: 'approvals',
      label:
        input.pendingApprovals > 0
          ? `Clear ${input.pendingApprovals} open approval${input.pendingApprovals === 1 ? '' : 's'}`
          : 'No open approvals (waiting on score feed)',
      done: input.pendingApprovals === 0,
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
