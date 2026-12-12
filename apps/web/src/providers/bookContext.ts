import { createContext } from 'react'
import type { Bucket } from '@broke-agent/contracts'
import type { BookState } from './bookTypes'

/** Kept in its own module so HMR of BookProvider does not remint the context. */
export type BookContextValue = BookState & {
  connectedAddress?: string
  setConnectedAddress: (addr?: string) => void
  refreshSnapshot: () => void
  refreshMarket: (opts?: { silent?: boolean }) => Promise<void>
  updateBucket: (
    patch: Partial<Bucket> & Pick<Bucket, 'id'>,
  ) => Promise<void>
  /** Switch the active plan (spend + editors follow this id). */
  selectBucket: (bucketId: string) => Promise<void>
  setWatchedSymbols: (symbols: string[]) => Promise<void>
  setBucketAllocations: (pcts: number[]) => Promise<void>
  /** Save this plan's stocks and weights together. Other plans stay unchanged. */
  setPlanAssets: (symbols: string[], pcts: number[]) => Promise<void>
  renewSpendPermission: (input: {
    usdcCapUsdc: number
    periodDays: number
  }) => Promise<void>
  pauseSpendPermission: () => Promise<void>
  /** Append a new plan and select it — never closes siblings. Returns new plan id. */
  createNewBucket: (input: {
    name: string
    risk: Bucket['risk']
    automation: Bucket['automation']
    usdcCapUsdc: number
    periodDays: number
  }) => Promise<string>
  /** End a plan: revoke its spend if live, mark closed, switch to another open plan. */
  closeBucket: (bucketId: string) => Promise<void>
  approveIntent: (key: string) => Promise<void>
  dismissPending: (key: string) => void
  /** Save startup-tour state (seen, checklist hidden) in the book. */
  setOnboarding: (patch: Partial<NonNullable<BookState['onboarding']>>) => Promise<void>
  /** Ask the agent to decide again for a failed trade's plan and stock. */
  retryIntent: (key: string) => Promise<void>
  runDataSpend: (kind: 'quote' | 'metrics') => Promise<void>
  busyKey: string | null
  chainUsdcBalance: bigint | null
  spendPermissionOnChain: boolean
  x402SettlementLast: 'cdp' | 'offchain-budget' | null
  bookHydrating: boolean
  /** True when the book cannot load until the wallet signs again. */
  walletAuthNeeded: boolean
  /** True while a wallet signature request is open. */
  walletAuthSigning: boolean
  /** True when the next click should open the wallet signature. */
  walletAuthPending: boolean
  /** Sign from a click, then reload the book. */
  confirmWalletAuth: () => Promise<void>
  /**
   * Wallet personal_sign headers for authenticated /api calls.
   * Background polls must pass `{ interactive: false }` so Coinbase
   * is not prompted without a user gesture.
   */
  authHeaders: (opts?: {
    interactive?: boolean
  }) => Promise<Record<string, string>>
}

export const BookContext = createContext<BookContextValue | null>(null)
