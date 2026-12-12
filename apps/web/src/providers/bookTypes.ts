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
  /** All plans for this wallet (source of truth). */
  buckets: Bucket[]
  /** Selected plan id — drives `bucket` / spend mirrors below. */
  activeBucketId: string
  /** Active plan projection (always `buckets.find(activeBucketId)`). */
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
    href: 'plans' | 'approvals' | null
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
  /** Per-plan renew offsets (trades before offset ignore the period cap). */
  capSpendOffsetByBucket: Record<string, bigint>
  /** Active plan offset mirror. */
  capSpendOffset: bigint
  /** Per-plan signed Base spend permissions. */
  spendByBucket: Record<string, StoredSpendPermission | null>
  /** Active plan spend mirror — used for status/revoke. */
  spendPermission: StoredSpendPermission | null
  /** Yahoo tickers the agent listens on (market feed universe). */
  watchedSymbols: string[]
  /** Startup tour: saved in the book so it follows the wallet across devices. */
  onboarding?: BookOnboarding
}

export type BookOnboarding = {
  /** When the 5-step guide was finished or skipped; null shows it on next open. */
  tourSeenAt: string | null
  /** When the user hid the Getting started checklist on Overview. */
  checklistHiddenAt?: string | null
}
