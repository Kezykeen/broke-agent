import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccount } from 'wagmi'
import type { Bucket, Trade, X402Receipt } from '@broke-agent/contracts'
import {
  approveForExecution,
  dismissIntent,
  getWalletSnapshot,
  sharesForUsdc,
  spentAgainstCap,
} from '@broke-agent/executor'
import { BudgetTracker, usdcToMicro } from '@broke-agent/x402'
import { createBucket } from '@broke-agent/contracts'
import { humanizeError } from '../functions/humanizeError'
import { markBucketNav } from '../functions/markBucket'
import { scaleIndexToBookNav } from '../functions/portfolioSeries'
import { useMarketFeed } from '../hooks/useMarketFeed'
import { usePaidFetchMutation } from '../hooks/usePaidFetchMutation'
import { useSpendPermissionActions } from '../hooks/useSpendPermissionActions'
import { useSpendPermissionStatus } from '../hooks/useSpendPermissionStatus'
import { useUsdcBalance } from '../hooks/useUsdcBalance'
import {
  durableFromBook,
  fetchBookState,
  putBookState,
  type BookDurableRecord,
} from '../lib/bookApi'
import { executeTradeOnchain } from '../lib/tradesApi'
import { clearWalletAuth, getWalletAuthHeaders } from '../lib/walletAuth'
import { queryKeys } from '../lib/queryKeys'
import { useToast } from './ToastProvider'
import {
  companyIdsForSymbols,
  normalizeWatchedSymbols,
} from '../data/companies'
import {
  defaultBookState,
  derivePriorities,
  emptyBookState,
} from '../functions/emptyBook'
import {
  allocationCompanyIdsMatch,
  applyAllocationPcts,
  syncAllocationsToSymbols,
} from '../functions/syncBucketAllocations'
import type { BookState } from './bookTypes'
import { BookContext, type BookContextValue } from './bookContext'

/** Prefer chain remaining, but never above the book’s current period cap (stale status). */
function allowanceFromChain(
  bucketCap: bigint,
  remainingSpend: bigint,
): bigint {
  if (remainingSpend < 0n) return 0n
  return remainingSpend > bucketCap ? bucketCap : remainingSpend
}

function snapshotFor(
  bucket: Bucket,
  trades: readonly Trade[],
  capSpendOffset: bigint = 0n,
  usdcBalance?: bigint,
  chainAllowance?: { authorized: boolean; allowanceLeft: bigint } | null,
) {
  const spent = spentAgainstCap(trades, bucket.id)
  const effective = spent > capSpendOffset ? spent - capSpendOffset : 0n
  const local = getWalletSnapshot({
    bucket,
    spentAgainstCap: effective,
    usdcBalance,
  })
  if (!chainAllowance) return local
  const allowanceLeft = allowanceFromChain(
    bucket.permission.usdcCap,
    chainAllowance.allowanceLeft,
  )
  return {
    ...local,
    allowanceLeft,
    // Chain remainingSpend is SoT when a signed permission exists
    authorized:
      bucket.status === 'active' &&
      chainAllowance.authorized &&
      allowanceLeft > 0n,
  }
}

function emptyMarket(): Pick<
  BookState,
  | 'quotes'
  | 'chartSeries'
  | 'filings'
  | 'marketStatus'
  | 'marketAsOf'
  | 'marketError'
  | 'lastSpendPayload'
> {
  return {
    quotes: [],
    chartSeries: [],
    filings: [],
    marketStatus: 'loading',
    marketAsOf: null,
    marketError: null,
    lastSpendPayload: null,
  }
}

function initialState(userId: string): BookState {
  return { ...emptyBookState(userId), ...emptyMarket() }
}

function hydrateFromRecord(
  userId: string,
  record: BookDurableRecord,
): BookState {
  const base = initialState(userId)
  const trades = record.trades ?? []
  const watchedSymbols = normalizeWatchedSymbols(record.watchedSymbols)
  const rawAllocations = record.bucket?.allocations?.length
    ? record.bucket.allocations
    : base.bucket.allocations
  const allocations = allocationCompanyIdsMatch(rawAllocations, watchedSymbols)
    ? rawAllocations
    : syncAllocationsToSymbols(rawAllocations, watchedSymbols)
  // Merge so partial/corrupt server records (e.g. missing permission) never crash
  const bucket = {
    ...base.bucket,
    ...record.bucket,
    userId,
    permission: {
      ...base.bucket.permission,
      ...(record.bucket?.permission ?? {}),
      tokenPermissions: companyIdsForSymbols(watchedSymbols).map(
        (id) => `trade:${id}`,
      ),
    },
    allocations,
  }
  const capSpendOffset = record.capSpendOffset ?? 0n
  return {
    ...base,
    userId,
    bucket,
    trades,
    intents: record.intents ?? [],
    scores: record.scores ?? [],
    receipts: record.receipts ?? [],
    budget: record.budget ?? base.budget,
    capSpendOffset,
    spendPermission: record.spendPermission ?? null,
    watchedSymbols,
    snapshot: snapshotFor(bucket, trades, capSpendOffset),
  }
}

export function BookProvider({ children }: { children: ReactNode }) {
  const { address: wagmiAddress, connector } = useAccount()
  const queryClient = useQueryClient()
  const usdcQuery = useUsdcBalance()
  const paidFetchMutation = usePaidFetchMutation()
  const toast = useToast()

  // Always lowercase so save/load hit the same server key as the wallet
  const userId = (wagmiAddress ?? 'anon').toLowerCase()
  const [address, setAddress] = useState<string | undefined>(wagmiAddress)
  const [state, setState] = useState<BookState>(() => initialState(userId))
  const [bookReady, setBookReady] = useState(() => !wagmiAddress)
  const marketQuery = useMarketFeed(state.watchedSymbols, bookReady)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [x402SettlementLast, setX402SettlementLast] = useState<
    'cdp' | 'offchain-budget' | null
  >(null)
  const stateRef = useRef(state)
  const budgetRef = useRef(
    new BudgetTracker(state.budget.total, state.budget.spent),
  )
  const marketErrorToasted = useRef<string | null>(null)
  const hydratedUserRef = useRef<string | null>(null)
  const activeUserRef = useRef(userId)
  const bookUpdatedAtRef = useRef<string | null>(null)

  const authHeaders = useCallback(async () => {
    if (!wagmiAddress || !connector) {
      throw new Error('Connect a wallet to continue')
    }
    const provider = (await connector.getProvider()) as {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
    }
    return getWalletAuthHeaders(wagmiAddress, provider)
  }, [connector, wagmiAddress])

  const bookStateQuery = useQuery({
    queryKey: queryKeys.book.state(userId),
    queryFn: async () => {
      const headers = await authHeaders()
      return fetchBookState(userId, headers)
    },
    staleTime: 0,
    // Re-read every 30s so suggestions the worker creates show up in Approvals without a reload.
    refetchInterval: 30_000,
    enabled: Boolean(wagmiAddress && connector),
    retry: (count, err) => {
      // Don't spin on auth failures
      if (err instanceof Error && /auth|signature|401|403/i.test(err.message)) {
        return false
      }
      return count < 1
    },
  })

  const spendActions = useSpendPermissionActions(
    state.bucket.id,
    state.watchedSymbols,
  )
  const spendStatusQuery = useSpendPermissionStatus(
    state.bucket.id,
    state.spendPermission,
  )

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    budgetRef.current = new BudgetTracker(state.budget.total, state.budget.spent)
  }, [state.budget.total, state.budget.spent])

  const flushBook = useCallback(
    async (book: BookState) => {
      const id = (wagmiAddress ?? book.userId ?? 'anon').toLowerCase()
      if (id === 'anon') {
        throw new Error('Connect a wallet before saving')
      }
      const payload = {
        ...durableFromBook(book),
        userId: id,
        watchedSymbols: normalizeWatchedSymbols(book.watchedSymbols),
      }
      const attempt = async () => {
        const headers = await authHeaders()
        return putBookState(payload, headers, bookUpdatedAtRef.current)
      }
      let record: Awaited<ReturnType<typeof putBookState>>
      try {
        record = await attempt()
      } catch (err) {
        // Base Account ERC-1271 / stale sessionStorage signature — resign once.
        const msg = err instanceof Error ? err.message : String(err)
        if (!/signature|401|auth/i.test(msg)) throw err
        clearWalletAuth()
        record = await attempt()
      }
      bookUpdatedAtRef.current = record.updatedAt ?? null
      queryClient.setQueryData(queryKeys.book.state(id), record)
      return record
    },
    [authHeaders, queryClient, wagmiAddress],
  )

  // Switch wallet scope only when the address actually changes (not StrictMode remounts).
  useEffect(() => {
    if (activeUserRef.current === userId) {
      setAddress(wagmiAddress)
      return
    }
    if (activeUserRef.current !== 'anon') clearWalletAuth()
    activeUserRef.current = userId
    hydratedUserRef.current = null
    bookUpdatedAtRef.current = null
    setBookReady(!wagmiAddress)
    setAddress(wagmiAddress)
    const next = initialState(userId)
    stateRef.current = next
    budgetRef.current = new BudgetTracker(next.budget.total, next.budget.spent)
    setState(next)
  }, [userId, wagmiAddress])

  // Hydrate from /api/book/state as soon as the first response exists (don't wait on refetch).
  useEffect(() => {
    if (!wagmiAddress) {
      setBookReady(true)
      return
    }
    if (hydratedUserRef.current === userId) return
    if (activeUserRef.current !== userId) return
    if (bookStateQuery.isPending) return

    const record = bookStateQuery.data
    const isNew = !record
    // New wallet: seed default listen symbols so market feed is not stuck idle
    const next = record
      ? hydrateFromRecord(userId, record)
      : defaultBookState(userId)
    budgetRef.current = new BudgetTracker(next.budget.total, next.budget.spent)
    bookUpdatedAtRef.current = record?.updatedAt ?? null
    hydratedUserRef.current = userId
    stateRef.current = next
    setBookReady(true)
    setState({
      ...next,
      marketStatus: next.watchedSymbols.length ? 'loading' : 'idle',
      snapshot: snapshotFor(
        next.bucket,
        next.trades,
        next.capSpendOffset ?? 0n,
        usdcQuery.data?.balance,
      ),
    })

    if (isNew) {
      void flushBook(next)
        .then((saved) => {
          bookUpdatedAtRef.current = saved.updatedAt ?? null
        })
        .catch(() => {
          /* keep in-memory defaults; user can still edit/save later */
        })
    }
  }, [
    userId,
    wagmiAddress,
    bookStateQuery.data,
    bookStateQuery.dataUpdatedAt,
    bookStateQuery.isPending,
    usdcQuery.data?.balance,
    flushBook,
  ])

  // After hydration, bring in intents and scores the worker created since (merged by key;
  // an intent the user is already acting on here keeps its local state).
  useEffect(() => {
    if (hydratedUserRef.current !== userId) return
    const record = bookStateQuery.data
    if (!record?.intents?.length) return
    setState((prev) => {
      const known = new Set(prev.intents.map((i) => i.key))
      const fresh = record.intents!.filter((i) => !known.has(i.key))
      if (!fresh.length) return prev
      return { ...prev, intents: [...fresh, ...prev.intents], scores: record.scores ?? prev.scores }
    })
  }, [userId, bookStateQuery.data, bookStateQuery.dataUpdatedAt])

  // Apply react-query market bootstrap into book state
  useEffect(() => {
    if (!bookReady) {
      setState((prev) =>
        prev.marketStatus === 'loading'
          ? prev
          : { ...prev, marketStatus: 'loading', marketError: null },
      )
      return
    }
    if (marketQuery.isFetching && !marketQuery.data) {
      setState((prev) => ({
        ...prev,
        marketStatus: prev.marketStatus === 'live' ? 'live' : 'loading',
        marketError: null,
      }))
      return
    }
    // Symbol change with placeholder previous data — stay live until new payload lands
    if (marketQuery.isFetching && marketQuery.data && marketQuery.isPlaceholderData) {
      return
    }
    if (marketQuery.isError) {
      const msg = humanizeError(marketQuery.error, 'Live prices unavailable')
      setState((prev) => ({
        ...prev,
        marketStatus: 'error',
        marketError: msg,
      }))
      if (marketErrorToasted.current !== msg) {
        marketErrorToasted.current = msg
        toast.error(msg, 'Prices')
      }
      return
    }
    if (marketQuery.data) {
      marketErrorToasted.current = null
    }
    const data = marketQuery.data
    if (!data) return

    setState((prev) => {
      const marked = markBucketNav(prev.bucket, data.quotes)
      const navUsdc = Number(marked.usdcTotal) / 1_000_000
      const rawSeries = data.series ?? []
      const chartSeries =
        navUsdc > 0 ? scaleIndexToBookNav(rawSeries, navUsdc) : rawSeries
      const chain = spendStatusQuery.data?.status
      return {
        ...prev,
        bucket: marked,
        quotes: data.quotes,
        filings: data.filings,
        chartSeries,
        marketStatus: 'live',
        marketAsOf: data.asOf,
        marketError: null,
        snapshot: snapshotFor(
          marked,
          prev.trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
          chain
            ? {
                authorized: chain.isActive && chain.remainingSpend > 0n,
                allowanceLeft: chain.remainingSpend,
              }
            : null,
        ),
      }
    })
  }, [
    bookReady,
    marketQuery.data,
    marketQuery.isError,
    marketQuery.isFetching,
    marketQuery.isPlaceholderData,
    marketQuery.error,
    toast,
    usdcQuery.data?.balance,
    spendStatusQuery.data?.status,
  ])

  // Refresh snapshot when chain USDC / spend status changes
  useEffect(() => {
    const chain = spendStatusQuery.data?.status
    setState((prev) => ({
      ...prev,
      snapshot: snapshotFor(
        prev.bucket,
        prev.trades,
        prev.capSpendOffset,
        usdcQuery.data?.balance,
        chain
          ? {
              authorized: chain.isActive && chain.remainingSpend > 0n,
              allowanceLeft: chain.remainingSpend,
            }
          : null,
      ),
    }))
  }, [usdcQuery.data?.balance, spendStatusQuery.data?.status])

  const refreshMarket = useCallback(
    async (_opts?: { silent?: boolean }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.market.all })
      await marketQuery.refetch()
    },
    [marketQuery, queryClient],
  )

  const setConnectedAddress = useCallback((addr?: string) => {
    setAddress(addr)
  }, [])

  const refreshSnapshot = useCallback(() => {
    void usdcQuery.refetch()
    void spendStatusQuery.refetch()
    setState((prev) => {
      const chain = spendStatusQuery.data?.status
      return {
        ...prev,
        snapshot: snapshotFor(
          prev.bucket,
          prev.trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
          chain
            ? {
                authorized: chain.isActive && chain.remainingSpend > 0n,
                allowanceLeft: chain.remainingSpend,
              }
            : null,
        ),
      }
    })
  }, [spendStatusQuery, usdcQuery])

  const updateBucket = useCallback(
    async (patch: Partial<Bucket> & Pick<Bucket, 'id'>) => {
      const prev = stateRef.current
      if (prev.bucket.id !== patch.id) return
      const bucket = { ...prev.bucket, ...patch }
      const next: BookState = {
        ...prev,
        bucket,
        snapshot: snapshotFor(
          bucket,
          prev.trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
        ),
      }
      stateRef.current = next
      setState(next)
      try {
        await flushBook(next)
      } catch (err) {
        toast.error(humanizeError(err, 'Could not save plan'), 'Save failed')
        throw err
      }
    },
    [flushBook, toast, usdcQuery.data?.balance],
  )

  const setWatchedSymbols = useCallback(
    async (symbols: string[]) => {
      if (!wagmiAddress) {
        throw new Error('Connect a wallet before saving your watch list')
      }
      if (hydratedUserRef.current !== userId) {
        throw new Error('Still loading your plan — try again in a moment')
      }
      const prev = stateRef.current
      const watchedSymbols = normalizeWatchedSymbols(symbols)
      const allocations = syncAllocationsToSymbols(
        prev.bucket.allocations,
        watchedSymbols,
      )
      const bucket: Bucket = {
        ...prev.bucket,
        allocations,
        permission: {
          ...prev.bucket.permission,
          tokenPermissions: companyIdsForSymbols(watchedSymbols).map(
            (id) => `trade:${id}`,
          ),
        },
      }
      const next: BookState = {
        ...prev,
        userId,
        watchedSymbols,
        bucket,
        snapshot: snapshotFor(
          bucket,
          prev.trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
        ),
      }
      stateRef.current = next
      setState(next)
      try {
        await flushBook(next)
        toast.success(
          `Watching ${watchedSymbols.length} stock${watchedSymbols.length === 1 ? '' : 's'}`,
          'Watch list saved',
        )
        await queryClient.invalidateQueries({ queryKey: queryKeys.market.all })
      } catch (err) {
        toast.error(
          humanizeError(err, 'Could not save watch list'),
          'Save failed',
        )
        throw err
      }
    },
    [flushBook, queryClient, toast, userId, usdcQuery.data?.balance, wagmiAddress],
  )

  const setBucketAllocations = useCallback(
    async (pcts: number[]) => {
      if (!wagmiAddress) {
        throw new Error('Connect a wallet before saving allocations')
      }
      if (hydratedUserRef.current !== userId) {
        throw new Error('Still loading your plan — try again in a moment')
      }
      const prev = stateRef.current
      const allocations = applyAllocationPcts(prev.bucket.allocations, pcts)
      const bucket: Bucket = { ...prev.bucket, allocations }
      const next: BookState = {
        ...prev,
        userId,
        bucket,
        snapshot: snapshotFor(
          bucket,
          prev.trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
        ),
      }
      stateRef.current = next
      setState(next)
      try {
        await flushBook(next)
        toast.success('Allocation weights saved', 'Allocations')
      } catch (err) {
        toast.error(
          humanizeError(err, 'Could not save allocations'),
          'Save failed',
        )
        throw err
      }
    },
    [flushBook, toast, userId, usdcQuery.data?.balance, wagmiAddress],
  )

  const renewSpendPermission = useCallback(
    async (input: { usdcCapUsdc: number; periodDays: number }) => {
      setBusyKey('renew')
      try {
        const result = await spendActions.renew.mutateAsync(input)
        const prev = stateRef.current
        const bucket: Bucket = {
          ...prev.bucket,
          status: 'active',
          permission: result.bucketPermission,
        }
        const capSpendOffset = spentAgainstCap(prev.trades, prev.bucket.id)
        const next: BookState = {
          ...prev,
          bucket,
          capSpendOffset,
          spendPermission: result.permission,
          snapshot: snapshotFor(
            bucket,
            prev.trades,
            capSpendOffset,
            usdcQuery.data?.balance,
            {
              authorized: true,
              allowanceLeft: result.bucketPermission.usdcCap,
            },
          ),
        }
        stateRef.current = next
        setState(next)
        // Seed status cache so Spend left doesn’t briefly keep a prior remainingSpend.
        if (wagmiAddress) {
          queryClient.setQueryData(
            queryKeys.wallet.spendPermission(
              wagmiAddress,
              result.permission.permissionHash ??
                result.permission.signature?.slice(0, 18),
            ),
            {
              permission: result.permission,
              status: {
                remainingSpend: result.bucketPermission.usdcCap,
                isActive: true,
                isRevoked: false,
                isExpired: false,
                isApprovedOnchain: true,
                nextPeriodStart: new Date(),
                currentPeriod: {
                  start: 0,
                  end: 0,
                  spend: 0n,
                },
              },
            },
          )
        }
        await flushBook(next)
        toast.success(
          `${input.usdcCapUsdc} USDC for ${input.periodDays} days is ready`,
          'Spend limit renewed',
        )
      } catch (err) {
        console.error('[renewSpendPermission]', err)
        toast.error(
          humanizeError(err, 'Could not renew spend limit'),
          'Renew failed',
        )
        throw err
      } finally {
        setBusyKey(null)
      }
    },
    [
      flushBook,
      queryClient,
      spendActions.renew,
      toast,
      usdcQuery.data?.balance,
      wagmiAddress,
    ],
  )

  const pauseSpendPermission = useCallback(async () => {
    setBusyKey('pause')
    try {
      const permission =
        spendStatusQuery.data?.permission ?? stateRef.current.spendPermission
      if (!permission) {
        throw new Error(
          'No active spend limit to pause — renew a limit first',
        )
      }

      if (stateRef.current.bucket.status === 'active') {
        await spendActions.revoke.mutateAsync(permission)
        const prev = stateRef.current
        const bucket: Bucket = { ...prev.bucket, status: 'paused' }
        const next: BookState = {
          ...prev,
          bucket,
          spendPermission: null,
          snapshot: snapshotFor(
            bucket,
            prev.trades,
            prev.capSpendOffset,
            usdcQuery.data?.balance,
            { authorized: false, allowanceLeft: 0n },
          ),
        }
        stateRef.current = next
        setState(next)
        await flushBook(next)
        toast.success('The agent can no longer spend from your wallet', 'Spend paused')
      } else {
        throw new Error(
          'To resume, renew your spend limit — paused limits cannot be turned back on',
        )
      }
    } catch (err) {
      toast.error(
        humanizeError(err, 'Could not update spend limit'),
        'Spend limit',
      )
      throw err
    } finally {
      setBusyKey(null)
    }
  }, [
    flushBook,
    spendActions.revoke,
    spendStatusQuery.data?.permission,
    toast,
    usdcQuery.data?.balance,
  ])

  const createNewBucket = useCallback(
    async (input: {
      name: string
      risk: Bucket['risk']
      automation: Bucket['automation']
      usdcCapUsdc: number
      periodDays: number
    }) => {
      const prev = stateRef.current
      const bucket = createBucket({
        userId: prev.userId,
        name: input.name,
        usdcTotal: 0n,
        risk: input.risk,
        automation: input.automation,
        usdcCap: usdcToMicro(input.usdcCapUsdc),
        periodDays: input.periodDays,
        companyIds: companyIdsForSymbols(prev.watchedSymbols),
      })
      bucket.status = 'paused'
      bucket.permission = {
        ...bucket.permission,
        hash: 'pending_onchain',
        expires: new Date(0).toISOString(),
      }
      const next: BookState = {
        ...prev,
        bucket,
        intents: [],
        trades: [],
        scores: [],
        capSpendOffset: 0n,
        spendPermission: null,
        snapshot: snapshotFor(bucket, [], 0n, usdcQuery.data?.balance),
      }
      stateRef.current = next
      setState(next)
      try {
        await flushBook(next)
        toast.success(
          `“${input.name}” is ready — renew your spend limit to allow trades`,
          'Plan created',
        )
        void refreshMarket()
      } catch (err) {
        toast.error(humanizeError(err, 'Could not create plan'), 'Create failed')
        throw err
      }
    },
    [flushBook, refreshMarket, toast, usdcQuery.data?.balance],
  )

  const approveIntent = useCallback(async (key: string) => {
    setBusyKey(key)
    try {
      const book = stateRef.current
      const found = book.intents.find((i) => i.key === key)
      if (!found) throw new Error('Recommendation not found')

      const chain = spendStatusQuery.data?.status
      const spenderConfigured = Boolean(
        spendActions.walletConfig.data?.spenderConfigured,
      )
      if (spenderConfigured && (!chain || !chain.isActive)) {
        throw new Error(
          'An active spend limit is required — renew it in Wallet',
        )
      }
      const snap = snapshotFor(
        book.bucket,
        book.trades,
        book.capSpendOffset,
        usdcQuery.data?.balance,
        chain
          ? {
              authorized: chain.isActive && chain.remainingSpend > 0n,
              allowanceLeft: chain.remainingSpend,
            }
          : null,
      )
      if (!snap.authorized) {
        throw new Error('Spend is locked — renew your limit in Wallet')
      }
      if (found.usdcAmount != null && found.usdcAmount > snap.allowanceLeft) {
        throw new Error(
          `This trade needs ${Number(found.usdcAmount) / 1e6} USDC but only ${Number(snap.allowanceLeft) / 1e6} remains on your cap`,
        )
      }

      if (found.action === 'sell') {
        const row = book.bucket.allocations.find((a) => a.companyId === found.companyId)
        const need = sharesForUsdc(found.companyId, found.usdcAmount ?? 0n)
        if (!row || row.tokenHeld < need) {
          throw new Error('Not enough shares to sell — buy first or dismiss')
        }
      }

      if (found.action === 'buy' && found.usdcAmount != null) {
        const row = book.bucket.allocations.find((a) => a.companyId === found.companyId)
        if (!row || row.cashLeft < found.usdcAmount) {
          throw new Error('Not enough cash in this allocation to buy')
        }
      }

      const working = approveForExecution(found)
      setState((prev) => ({
        ...prev,
        intents: prev.intents.map((i) => (i.key === key ? working : i)),
      }))
      // Persist approval first so the server sees route: execute
      const approvedBook: BookState = {
        ...stateRef.current,
        intents: stateRef.current.intents.map((i) =>
          i.key === key ? working : i,
        ),
      }
      stateRef.current = approvedBook
      await flushBook(approvedBook)

      const headers = await authHeaders()
      const result = await executeTradeOnchain(
        { userId: approvedBook.userId, intentKey: key },
        headers,
      )

      const next = hydrateFromRecord(approvedBook.userId, result.record)
      if (approvedBook.quotes.length) {
        next.bucket = markBucketNav(next.bucket, approvedBook.quotes)
        next.quotes = approvedBook.quotes
        next.chartSeries = approvedBook.chartSeries
        next.filings = approvedBook.filings
        next.marketStatus = approvedBook.marketStatus
        next.marketAsOf = approvedBook.marketAsOf
      }
      next.snapshot = snapshotFor(
        next.bucket,
        next.trades,
        next.capSpendOffset,
        usdcQuery.data?.balance,
      )
      bookUpdatedAtRef.current = result.record.updatedAt ?? null
      stateRef.current = next
      setState(next)

      if (result.intent.state === 'confirmed' && result.settlement === 'onchain') {
        toast.success('Trade completed on Base', 'Done')
      } else if (
        result.intent.state === 'failed' ||
        result.intent.state === 'rejected'
      ) {
        toast.error('This trade could not be completed', 'Trade stopped')
      }
    } catch (err) {
      toast.error(humanizeError(err, 'Could not complete trade'), 'Trade failed')
    } finally {
      setBusyKey(null)
    }
  }, [
    authHeaders,
    flushBook,
    spendActions.walletConfig.data?.spenderConfigured,
    spendStatusQuery.data?.status,
    toast,
    usdcQuery.data?.balance,
  ])

  const dismissPending = useCallback(
    (key: string) => {
      const prev = stateRef.current
      const target = prev.intents.find((i) => i.key === key)
      let nextIntent = target
      if (target) {
        try {
          nextIntent = dismissIntent(target)
        } catch {
          nextIntent = target
        }
      }
      const next: BookState = {
        ...prev,
        intents: prev.intents.map((i) =>
          i.key === key && nextIntent ? nextIntent : i,
        ),
      }
      stateRef.current = next
      setState(next)
      void flushBook(next).catch((err) => {
        toast.error(
          humanizeError(err, 'Could not save your plan'),
          'Save failed',
        )
      })
    },
    [flushBook, toast],
  )

  const runDataSpend = useCallback(
    async (kind: 'quote' | 'metrics') => {
      setBusyKey(`spend:${kind}`)
      try {
        const symbol =
          stateRef.current.quotes[0]?.symbol ??
          stateRef.current.bucket.allocations[0]?.companyId.toUpperCase() ??
          'NVDA'
        // News/listening is never user-billed — research market data only.
        const remaining = await budgetRef.current.remaining('data')

        const headers = await authHeaders()
        const paid = await paidFetchMutation.mutateAsync({
          kind,
          symbol,
          payer: address ?? stateRef.current.userId,
          purpose: 'research',
          maxPriceMicro: usdcToMicro(0.2),
          budgetRemainingMicro: remaining,
          authHeaders: headers,
        })

        budgetRef.current.charge(paid.receipt.amount)
        setX402SettlementLast(paid.settlement)
        const prev = stateRef.current
        const next: BookState = {
          ...prev,
          budget: budgetRef.current.snapshot(),
          receipts: [paid.receipt as X402Receipt, ...prev.receipts],
          lastSpendPayload: {
            settlement: paid.settlement,
            payload: paid.payload,
          },
        }
        stateRef.current = next
        setState(next)
        await flushBook(next)
        toast.success(
          `Paid ${Number(paid.receipt.amount) / 1e6} USDC for research`,
          'Purchase complete',
        )
      } catch (err) {
        toast.error(
          humanizeError(err, 'Could not complete purchase'),
          'Purchase failed',
        )
      } finally {
        setBusyKey(null)
      }
    },
    [address, authHeaders, flushBook, paidFetchMutation, toast],
  )

  const pendingApprovals = state.intents.filter(
    (i) => i.state === 'created' && i.route === 'suggest',
  ).length

  const priorities = derivePriorities({
    connected: Boolean(address),
    spendOnChain: Boolean(spendStatusQuery.data?.status?.isActive),
    pendingApprovals,
  })

  const value = useMemo<BookContextValue>(
    () => ({
      ...state,
      priorities,
      connectedAddress: address,
      setConnectedAddress,
      refreshSnapshot,
      refreshMarket,
      updateBucket,
      setWatchedSymbols,
      setBucketAllocations,
      renewSpendPermission,
      pauseSpendPermission,
      createNewBucket,
      approveIntent,
      dismissPending,
      runDataSpend,
      busyKey,
      chainUsdcBalance: usdcQuery.data?.balance ?? null,
      spendPermissionOnChain: Boolean(spendStatusQuery.data?.status?.isActive),
      x402SettlementLast,
      bookHydrating: Boolean(wagmiAddress) && !bookReady,
      authHeaders,
    }),
    [
      state,
      priorities,
      address,
      setConnectedAddress,
      refreshSnapshot,
      refreshMarket,
      updateBucket,
      setWatchedSymbols,
      setBucketAllocations,
      renewSpendPermission,
      pauseSpendPermission,
      createNewBucket,
      approveIntent,
      dismissPending,
      runDataSpend,
      busyKey,
      authHeaders,
      usdcQuery.data?.balance,
      spendStatusQuery.data?.status?.isActive,
      x402SettlementLast,
      bookReady,
      wagmiAddress,
    ],
  )

  return <BookContext.Provider value={value}>{children}</BookContext.Provider>
}

export function useBook() {
  const ctx = useContext(BookContext)
  if (!ctx) throw new Error('useBook must be used within BookProvider')
  return ctx
}
