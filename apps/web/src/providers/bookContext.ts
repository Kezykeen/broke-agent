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
  setWatchedSymbols: (symbols: string[]) => Promise<void>
  setBucketAllocations: (pcts: number[]) => Promise<void>
  renewSpendPermission: (input: {
    usdcCapUsdc: number
    periodDays: number
  }) => Promise<void>
  pauseSpendPermission: () => Promise<void>
  createNewBucket: (input: {
    name: string
    risk: Bucket['risk']
    automation: Bucket['automation']
    usdcCapUsdc: number
    periodDays: number
  }) => Promise<void>
  approveIntent: (key: string) => Promise<void>
  dismissPending: (key: string) => void
  runDataSpend: (kind: 'quote' | 'metrics') => Promise<void>
  /** On-chain USDC transfer to treasury, then server credits data budget. */
  fundDataBudget: (usdc: number) => Promise<void>
  busyKey: string | null
  chainUsdcBalance: bigint | null
  spendPermissionOnChain: boolean
  x402SettlementLast: 'cdp' | 'offchain-budget' | null
  bookHydrating: boolean
}

export const BookContext = createContext<BookContextValue | null>(null)
