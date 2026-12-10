import type {
  Bucket,
  OrderIntent,
  StockScore,
  Trade,
  WalletSnapshot,
  X402Receipt,
} from '@broke-agent/contracts'
import type { FilingHit, LiveQuote } from '@broke-agent/marketdata'
import type { BudgetSnapshot } from '@broke-agent/x402'
import type { StoredSpendPermission } from '../lib/chain/spendPermission'

export type MarketStatus = 'idle' | 'loading' | 'live' | 'error'

export type BookState = {
  userId: string
  bucket: Bucket
  intents: OrderIntent[]
  trades: Trade[]
  receipts: X402Receipt[]
  scores: StockScore[]
  budget: BudgetSnapshot
  snapshot: WalletSnapshot
  priorities: {
    id: string
    label: string
    done: boolean
    doneLabel: string
    href: 'wallet' | 'approvals' | null
  }[]
  /** Live Yahoo marks */
  quotes: LiveQuote[]
  /** Chart series ending at live NAV ($k) */
  chartSeries: { month: string; value: number }[]
  filings: FilingHit[]
  marketStatus: MarketStatus
  marketAsOf: string | null
  marketError: string | null
  lastSpendPayload: unknown | null
  /** Trades before this offset no longer count against the period cap (set on renew). */
  capSpendOffset: bigint
  /** Signed Base spend permission — persisted with book state for status/revoke. */
  spendPermission: StoredSpendPermission | null
  /** Yahoo tickers the agent listens on (market feed universe). */
  watchedSymbols: string[]
}
