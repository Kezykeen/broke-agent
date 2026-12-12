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
import {
  isTradeErrorCode,
  tradeErrorBody,
  type Bucket,
  type Trade,
  type TradeErrorBody,
  type X402Receipt,
} from '@broke-agent/contracts'
import { ApiError } from '../lib/apiClient'
import {
  approveForExecution,
  dismissIntent,
  getWalletSnapshot,
  spentAgainstCap,
} from '@broke-agent/executor'
import { BudgetTracker, usdcToMicro } from '@broke-agent/x402'
import { createBucket } from '@broke-agent/contracts'
import { humanizeError } from '../functions/humanizeError'
import { markBucketNav } from '../functions/markBucket'
import { scaleIndexToBookNav } from '../functions/portfolioSeries'
import { spendPrimaryAction } from '../functions/spendActionCopy'
import { spendLockReason } from '../functions/spendLockReason'
import { useMarketFeed } from '../hooks/useMarketFeed'
import { usePaidFetchMutation } from '../hooks/usePaidFetchMutation'
import { useSpendPermissionActions } from '../hooks/useSpendPermissionActions'
import { useSpendPermissionStatus } from '../hooks/useSpendPermissionStatus'
import { useUsdcBalance } from '../hooks/useUsdcBalance'
import {
  durableFromBook,
  fetchBookState,
  fetchPlanRegion,
  REGION_BLOCKED_MESSAGE,
  isWalletAuthFailure,
  openWalletSession,
  putBookState,
  type BookDurableRecord,
} from '../lib/bookApi'
import { executeTradeOnchain, retryTrade } from '../lib/tradesApi'
import { readSpendPermissionStatus } from '../lib/chain/spendPermission'
import {
  clearWalletAuth,
  clearWalletLoginIntent,
  getWalletAuthHeaders,
  hasWalletLoginIntent,
  peekWalletAuthHeaders,
  WalletAuthRequiredError,
} from '../lib/walletAuth'
import { queryKeys } from '../lib/queryKeys'
import { useToast } from './ToastProvider'
import {
  companyIdsForSymbols,
  normalizeWatchedSymbols,
} from '../data/companies'
import {
  normalizeBookPlans,
  selectActiveBucket,
  withActiveBucket,
  withClosedBucket,
} from '../functions/bookPlans'
import {
  defaultBookState,
  derivePriorities,
  emptyBookState,
} from '../functions/emptyBook'
import {
  applyAllocationPcts,
  syncAllocationsToSymbols,
  fundFromSpendLimit,
  refundFromSpendLimit,
} from '../functions/syncBucketAllocations'
import {
  heldSymbolsBlockingRemoval,
  symbolsFromAllocations,
  unionPlanSymbols,
} from '../functions/planSymbols'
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

function hydrateBucket(
  base: Bucket,
  raw: Bucket | undefined,
  userId: string,
  watchedSymbols: string[],
): Bucket {
  const allocations = raw?.allocations?.length
    ? raw.allocations
    : raw?.allocations
      ? raw.allocations
      : syncAllocationsToSymbols([], watchedSymbols)
  return fundFromSpendLimit({
    ...base,
    ...raw,
    userId,
    permission: {
      ...base.permission,
      ...(raw?.permission ?? {}),
      tokenPermissions: allocations.map((row) => `trade:${row.companyId}`),
    },
    allocations,
  })
}

/** True when hydrating gave a plan cash it did not have in the saved record (save it back). */
function fundedOnLoad(record: BookDurableRecord | undefined, next: BookState): boolean {
  if (!record?.bucket) return false
  const saved = (record.bucket.allocations ?? []).reduce((s, r) => s + (r.cashLeft ?? 0n), 0n)
  const now = next.bucket.allocations.reduce((s, r) => s + r.cashLeft, 0n)
  const totalFixed = next.bucket.usdcTotal > (record.bucket.usdcTotal ?? 0n) && next.bucket.usdcTotal === now
  return (saved === 0n && now > 0n) || totalFixed
}

function hydrateFromRecord(
  userId: string,
  record: BookDurableRecord,
): BookState {
  const base = initialState(userId)
  const trades = record.trades ?? []
  const watchedSymbols = normalizeWatchedSymbols(record.watchedSymbols)
  const plans = normalizeBookPlans({
    userId,
    bucket: record.bucket,
    buckets: record.buckets,
    activeBucketId: record.activeBucketId,
    spendPermission: record.spendPermission ?? null,
    spendByBucket: record.spendByBucket,
    capSpendOffset: record.capSpendOffset ?? 0n,
    capSpendOffsetByBucket: record.capSpendOffsetByBucket,
  })

  const sourceBuckets =
    plans.buckets.length > 0
      ? plans.buckets
      : record.bucket
        ? [record.bucket]
        : [base.bucket]

  const buckets = sourceBuckets.map((raw) =>
    hydrateBucket(base.bucket, raw, userId, watchedSymbols),
  )
  const marketSymbols = unionPlanSymbols(buckets, watchedSymbols)
  const normalized = normalizeBookPlans({
    userId,
    buckets,
    activeBucketId: plans.activeBucketId || buckets[0]!.id,
    bucket: buckets.find((b) => b.id === plans.activeBucketId) ?? buckets[0]!,
    spendPermission: plans.spendPermission,
    spendByBucket: plans.spendByBucket,
    capSpendOffset: plans.capSpendOffset,
    capSpendOffsetByBucket: plans.capSpendOffsetByBucket,
  })

  return {
    ...base,
    userId,
    ...normalized,
    trades,
    intents: record.intents ?? [],
    scores: record.scores ?? [],
    receipts: record.receipts ?? [],
    budget: record.budget ?? base.budget,
    watchedSymbols: marketSymbols,
    onboarding: record.onboarding ?? { tourSeenAt: null },
    snapshot: snapshotFor(
      normalized.bucket,
      trades,
      normalized.capSpendOffset,
    ),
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
  const [walletAuthSigning, setWalletAuthSigning] = useState(false)
  const [walletAuthBlocked, setWalletAuthBlocked] = useState(false)
  const walletAuthPromptedRef = useRef<string | null>(null)
  const marketSymbols = unionPlanSymbols(state.buckets, state.watchedSymbols)
  const marketQuery = useMarketFeed(marketSymbols, bookReady)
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

  const authHeaders = useCallback(
    async (_opts?: { interactive?: boolean }) => {
      if (!wagmiAddress) {
        throw new Error('Connect a wallet to continue')
      }
      // The session cookie authorizes the request. A still-valid signature is
      // only a fallback while that cookie is being created.
      return peekWalletAuthHeaders(wagmiAddress) ?? {}
    },
    [wagmiAddress],
  )

  const signWalletSession = useCallback(async () => {
    if (!wagmiAddress || !connector) {
      throw new Error('Connect a wallet to continue')
    }
    const provider = (await connector.getProvider()) as {
      request: (args: {
        method: string
        params?: unknown[]
      }) => Promise<unknown>
    }
    const cached = peekWalletAuthHeaders(wagmiAddress)
    if (cached) {
      try {
        await openWalletSession(cached)
        return cached
      } catch (err) {
        if (!isWalletAuthFailure(err)) throw err
        clearWalletAuth()
      }
    }
    const headers = await getWalletAuthHeaders(wagmiAddress, provider, {
      interactive: true,
    })
    await openWalletSession(headers)
    return headers
  }, [connector, wagmiAddress])

  const confirmWalletAuth = useCallback(async () => {
    setWalletAuthSigning(true)
    try {
      await signWalletSession()
      clearWalletLoginIntent()
      setWalletAuthBlocked(false)
      walletAuthPromptedRef.current = null
      await queryClient.invalidateQueries({ queryKey: queryKeys.book.state(userId) })
      const latest = queryClient.getQueryState(queryKeys.book.state(userId))
      if (latest?.error instanceof WalletAuthRequiredError) {
        setWalletAuthBlocked(true)
      }
    } finally {
      setWalletAuthSigning(false)
    }
  }, [queryClient, signWalletSession, userId])

  const bookStateQuery = useQuery({
    queryKey: queryKeys.book.state(userId),
    queryFn: async () => {
      const cached =
        wagmiAddress != null ? peekWalletAuthHeaders(wagmiAddress) : null
      const load = () => fetchBookState(userId, cached ?? {})
      try {
        const record = await load()
        if (cached) void openWalletSession(cached).catch(() => undefined)
        return record
      } catch (err) {
        if (!isWalletAuthFailure(err)) throw err
        if (cached) {
          try {
            await openWalletSession(cached)
            return await fetchBookState(userId, cached)
          } catch (sessionErr) {
            if (!isWalletAuthFailure(sessionErr)) throw sessionErr
          }
        }
        throw new WalletAuthRequiredError()
      }
    },
    staleTime: 0,
    refetchInterval: () => (wagmiAddress ? 30_000 : false),
    enabled: Boolean(wagmiAddress && connector),
    retry: (count, err) => {
      if (err instanceof WalletAuthRequiredError) return false
      // Don't spin on auth failures
      if (err instanceof Error && /auth|signature|401|403/i.test(err.message)) {
        return false
      }
      return count < 1
    },
  })

  // A valid session loads the desk with no wallet prompt.
  // Right after Connect, ask the wallet once. Otherwise wait for Continue,
  // so the Base request starts from that click.
  useEffect(() => {
    if (!wagmiAddress) {
      setWalletAuthBlocked(false)
      walletAuthPromptedRef.current = null
      return
    }
    if (bookStateQuery.isSuccess) {
      setWalletAuthBlocked(false)
      walletAuthPromptedRef.current = null
      return
    }
    if (!(bookStateQuery.error instanceof WalletAuthRequiredError)) return
    if (walletAuthSigning || walletAuthBlocked) return
    if (walletAuthPromptedRef.current === userId) return
    walletAuthPromptedRef.current = userId
    if (!hasWalletLoginIntent()) {
      setWalletAuthBlocked(true)
      return
    }
    void confirmWalletAuth().catch(() => {
      setWalletAuthBlocked(true)
    })
  }, [
    wagmiAddress,
    userId,
    bookStateQuery.error,
    bookStateQuery.isSuccess,
    walletAuthSigning,
    walletAuthBlocked,
    confirmWalletAuth,
  ])

  const spendActions = useSpendPermissionActions(
    state.bucket.id,
    symbolsFromAllocations(state.bucket.allocations),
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
    async (book: BookState, opts?: { interactive?: boolean }) => {
      const interactive = opts?.interactive !== false
      const id = (wagmiAddress ?? book.userId ?? 'anon').toLowerCase()
      if (id === 'anon') {
        throw new Error('Connect a wallet before saving')
      }
      const payload = {
        ...durableFromBook(book),
        userId: id,
        watchedSymbols: unionPlanSymbols(book.buckets, book.watchedSymbols),
      }
      const attempt = async (headers?: Record<string, string>) => {
        const next = headers ?? (await authHeaders({ interactive }))
        return putBookState(payload, next, bookUpdatedAtRef.current)
      }
      let record: Awaited<ReturnType<typeof putBookState>>
      try {
        record = await attempt()
      } catch (err) {
        if (err instanceof WalletAuthRequiredError) throw err
        if (!interactive || !isWalletAuthFailure(err)) throw err
        const headers = await signWalletSession()
        record = await attempt(headers)
      }
      bookUpdatedAtRef.current = record.updatedAt ?? null
      queryClient.setQueryData(queryKeys.book.state(id), record)
      return record
    },
    [authHeaders, queryClient, signWalletSession, wagmiAddress],
  )

  // Switch wallet scope only when the address actually changes (not StrictMode remounts).
  // A refresh or reconnect can drop the address for a moment. Keep the signed
  // session through that gap so the wallet is not asked to sign again.
  useEffect(() => {
    if (!wagmiAddress) {
      setAddress(undefined)
      return
    }
    if (activeUserRef.current === userId) {
      setAddress(wagmiAddress)
      return
    }
    if (
      activeUserRef.current !== 'anon' &&
      activeUserRef.current !== userId
    ) {
      clearWalletAuth()
      setWalletAuthBlocked(false)
      walletAuthPromptedRef.current = null
    }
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
    if (
      bookStateQuery.isError &&
      bookStateQuery.error instanceof WalletAuthRequiredError
    ) {
      return
    }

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

    if (isNew || fundedOnLoad(record, next)) {
      void flushBook(next, { interactive: false })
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
    bookStateQuery.isError,
    bookStateQuery.error,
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
      const known = new Map(prev.intents.map((i) => [i.key, i]))
      const fresh = record.intents!.filter((i) => !known.has(i.key))
      // A failed or dismissed trade can be replaced by a new decision with the same key.
      const dead = new Set(['failed', 'rejected', 'expired'])
      const replaced = new Map(record.intents!
        .filter((i) => {
          const mine = known.get(i.key)
          if (!mine) return false
          // A failed or dismissed trade revived by a new decision with the same key, or
          // an unapproved suggestion the server superseded with a newer one.
          return (dead.has(mine.state) && !dead.has(i.state)) ||
            (mine.state === 'created' && mine.route === 'suggest' && dead.has(i.state))
        })
        .map((i) => [i.key, i]))
      if (!fresh.length && !replaced.size) return prev
      return {
        ...prev,
        intents: [...fresh, ...prev.intents.map((i) => replaced.get(i.key) ?? i)],
        scores: record.scores ?? prev.scores,
      }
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
      const markedBuckets = prev.buckets.map((plan) =>
        plan.status === 'closed' ? plan : markBucketNav(plan, data.quotes),
      )
      const marked =
        markedBuckets.find((plan) => plan.id === prev.bucket.id) ??
        markBucketNav(prev.bucket, data.quotes)
      const navUsdc = Number(marked.usdcTotal) / 1_000_000
      const rawSeries = data.series ?? []
      const chartSeries =
        navUsdc > 0 ? scaleIndexToBookNav(rawSeries, navUsdc) : rawSeries
      const chain = spendStatusQuery.data?.status
      const next = withActiveBucket({ ...prev, buckets: markedBuckets }, marked)
      return {
        ...next,
        quotes: data.quotes,
        filings: data.filings,
        chartSeries,
        marketStatus: 'live',
        marketAsOf: data.asOf,
        marketError: null,
        snapshot: snapshotFor(
          marked,
          prev.trades,
          next.capSpendOffset,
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
      setBusyKey('save')
      const bucket = { ...prev.bucket, ...patch }
      const next: BookState = {
        ...withActiveBucket(prev, bucket),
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
      } finally {
        setBusyKey(null)
      }
    },
    [flushBook, toast, usdcQuery.data?.balance],
  )

  const selectBucket = useCallback(
    async (bucketId: string) => {
      const prev = stateRef.current
      if (prev.activeBucketId === bucketId) return
      if (!prev.buckets.some((b) => b.id === bucketId)) return
      const selected = selectActiveBucket(prev, bucketId)
      const chain = spendStatusQuery.data?.status
      const next: BookState = {
        ...selected,
        snapshot: snapshotFor(
          selected.bucket,
          selected.trades,
          selected.capSpendOffset,
          usdcQuery.data?.balance,
          selected.spendPermission && chain
            ? {
                authorized: chain.isActive && chain.remainingSpend > 0n,
                allowanceLeft: chain.remainingSpend,
              }
            : null,
        ),
      }
      stateRef.current = next
      setState(next)
      try {
        await flushBook(next, { interactive: false })
      } catch (err) {
        if (err instanceof WalletAuthRequiredError) return
        toast.error(humanizeError(err, 'Could not switch plan'), 'Plan')
        throw err
      }
    },
    [flushBook, spendStatusQuery.data?.status, toast, usdcQuery.data?.balance],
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
        ...withActiveBucket(prev, bucket),
        userId,
        watchedSymbols,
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

  const setPlanAssets = useCallback(
    async (symbols: string[], pcts: number[]) => {
      if (!wagmiAddress) {
        throw new Error('Connect a wallet before saving this plan')
      }
      if (hydratedUserRef.current !== userId) {
        throw new Error('Still loading your plan — try again in a moment')
      }
      const prev = stateRef.current
      if (prev.bucket.status === 'closed') {
        throw new Error('Ended plans keep the stocks they finished with')
      }
      const nextSymbols = normalizeWatchedSymbols(symbols)
      const blocked = heldSymbolsBlockingRemoval(
        prev.bucket.allocations,
        nextSymbols,
      )
      if (blocked.length) {
        throw new Error(
          `${blocked.join(', ')} still ${blocked.length === 1 ? 'has' : 'have'} shares on this plan. Sell first, then remove ${blocked.length === 1 ? 'it' : 'them'}.`,
        )
      }
      if (nextSymbols.length > 0 && pcts.length !== nextSymbols.length) {
        throw new Error('Set a weight for every stock on this plan')
      }
      const allocations =
        nextSymbols.length === 0
          ? []
          : syncAllocationsToSymbols(
              prev.bucket.allocations,
              nextSymbols,
              pcts,
            )
      const bucket: Bucket = {
        ...prev.bucket,
        allocations,
        permission: {
          ...prev.bucket.permission,
          tokenPermissions: allocations.map((row) => `trade:${row.companyId}`),
        },
      }
      const buckets = prev.buckets.map((plan) =>
        plan.id === bucket.id ? bucket : plan,
      )
      const next: BookState = {
        ...withActiveBucket(prev, bucket),
        userId,
        watchedSymbols: unionPlanSymbols(buckets, prev.watchedSymbols),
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
        toast.success('Stocks and weights saved for this plan', 'Plan assets')
        await queryClient.invalidateQueries({ queryKey: queryKeys.market.all })
      } catch (err) {
        toast.error(
          humanizeError(err, 'Could not save plan assets'),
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
        ...withActiveBucket(prev, bucket),
        userId,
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

  /** Location-based restriction: stop before the wallet is asked to sign anything. */
  const assertPlanRegion = useCallback(async () => {
    const region = await queryClient
      .fetchQuery({ queryKey: queryKeys.book.region(), queryFn: fetchPlanRegion, staleTime: 60_000 })
      .catch(() => null) // the server still enforces it on save
    if (region?.blocked) throw new Error(region.message ?? REGION_BLOCKED_MESSAGE)
  }, [queryClient])

  const renewSpendPermission = useCallback(
    async (input: { usdcCapUsdc: number; periodDays: number }) => {
      setBusyKey('renew')
      try {
        await assertPlanRegion()
        const prev = stateRef.current
        // Replace, don't stack: revoke the live grant before authorizing the new cap.
        const previous =
          spendStatusQuery.data?.permission ?? prev.spendPermission
        const action = spendPrimaryAction({
          closed: prev.bucket.status === 'closed',
          hasOnChainGrant:
            Boolean(previous) &&
            prev.bucket.permission.hash !== 'pending_onchain',
          spend: spendLockReason(prev.bucket, prev.snapshot),
        })
        const result = await spendActions.renew.mutateAsync({
          ...input,
          previous,
        })
        const capSpendOffset = spentAgainstCap(prev.trades, prev.bucket.id)
        // A new limit is the plan's buying money: split it across the stocks by weight.
        const bucket: Bucket = refundFromSpendLimit(
          {
            ...prev.bucket,
            status: 'active',
            permission: result.bucketPermission,
          },
          capSpendOffset,
        )
        const next: BookState = {
          ...withActiveBucket(prev, bucket, {
            spendPermission: result.permission,
            capSpendOffset,
          }),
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
        // Drop the old grant’s status cache, then seed the replacement.
        if (wagmiAddress) {
          if (previous) {
            queryClient.removeQueries({
              queryKey: queryKeys.wallet.spendPermission(
                wagmiAddress,
                previous.permissionHash ??
                  previous.signature?.slice(0, 18),
              ),
            })
          }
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
          result.replaced
            ? `${input.usdcCapUsdc} USDC for ${input.periodDays} days replaced the previous grant`
            : `${input.usdcCapUsdc} USDC for ${input.periodDays} days is ready`,
          action.successTitle,
        )
      } catch (err) {
        console.error('[renewSpendPermission]', err)
        toast.error(
          humanizeError(err, 'Could not authorize spend'),
          'Spend failed',
        )
        throw err
      } finally {
        setBusyKey(null)
      }
    },
    [
      assertPlanRegion,
      flushBook,
      queryClient,
      spendActions.renew,
      spendStatusQuery.data?.permission,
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
          'No active spend to pause — activate spend first',
        )
      }

      if (stateRef.current.bucket.status === 'active') {
        await spendActions.revoke.mutateAsync(permission)
        const prev = stateRef.current
        const bucket: Bucket = { ...prev.bucket, status: 'paused' }
        const next: BookState = {
          ...withActiveBucket(prev, bucket, { spendPermission: null }),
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
          'To resume, renew spend — paused grants cannot be turned back on',
        )
      }
    } catch (err) {
        toast.error(
        humanizeError(err, 'Could not pause spend'),
        'Spend pause',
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
      setBusyKey('create')
      try {
        await assertPlanRegion()
        const prev = stateRef.current
        const bucket = createBucket({
          userId: prev.userId,
          name: input.name,
          usdcTotal: 0n,
          risk: input.risk,
          automation: input.automation,
          usdcCap: usdcToMicro(input.usdcCapUsdc),
          periodDays: input.periodDays,
          companyIds:
            prev.bucket.allocations.length > 0
              ? prev.bucket.allocations.map((row) => row.companyId)
              : companyIdsForSymbols(prev.watchedSymbols),
        })
        bucket.status = 'paused'
        bucket.permission = {
          ...bucket.permission,
          hash: 'pending_onchain',
          expires: new Date(0).toISOString(),
        }
        const next: BookState = {
          ...withActiveBucket(
            {
              ...prev,
              buckets: [...prev.buckets, bucket],
            },
            bucket,
            { spendPermission: null, capSpendOffset: 0n },
          ),
          // Keep sibling history — intents/trades stay book-wide, filtered by plan in UI.
          snapshot: snapshotFor(
            bucket,
            prev.trades,
            0n,
            usdcQuery.data?.balance,
          ),
        }
        stateRef.current = next
        setState(next)
        await flushBook(next)
        toast.success(
          `“${input.name}” is ready — activate spend to allow trades`,
          'Plan created',
        )
        void refreshMarket()
        return bucket.id
      } catch (err) {
        toast.error(humanizeError(err, 'Could not create plan'), 'Create failed')
        throw err
      } finally {
        setBusyKey(null)
      }
    },
    [assertPlanRegion, flushBook, refreshMarket, toast, usdcQuery.data?.balance],
  )

  const closeBucket = useCallback(
    async (bucketId: string) => {
      setBusyKey('close')
      try {
        const prev = stateRef.current
        const target = prev.buckets.find((b) => b.id === bucketId)
        if (!target) throw new Error('Plan not found')
        if (target.status === 'closed') return

        // Revoke on-chain spend for this plan when it is the live grant.
        const permission =
          prev.spendByBucket[bucketId] ??
          (prev.activeBucketId === bucketId
            ? spendStatusQuery.data?.permission ?? prev.spendPermission
            : null)
        if (permission && target.status === 'active') {
          await spendActions.revoke.mutateAsync(permission)
        }

        const closedState = withClosedBucket(prev, bucketId)
        const next: BookState = {
          ...closedState,
          snapshot: snapshotFor(
            closedState.bucket,
            closedState.trades,
            closedState.capSpendOffset,
            usdcQuery.data?.balance,
            { authorized: false, allowanceLeft: 0n },
          ),
        }
        stateRef.current = next
        setState(next)
        await flushBook(next)
        toast.success(`“${target.name}” moved to ended plans`, 'Plan ended')
      } catch (err) {
        toast.error(humanizeError(err, 'Could not end plan'), 'Plan')
        throw err
      } finally {
        setBusyKey(null)
      }
    },
    [
      flushBook,
      spendActions.revoke,
      spendStatusQuery.data?.permission,
      toast,
      usdcQuery.data?.balance,
    ],
  )

  /** The suggestion as it was before Approve, to restore it if the trade fails. */
  const lastSuggestion = useRef(new Map<string, BookState['intents'][number]>())
  const approveIntent = useCallback(async (key: string) => {
    setBusyKey(key)
    try {
      const book = stateRef.current
      const found = book.intents.find((i) => i.key === key)
      if (!found) throw new Error('Recommendation not found')

      const plan = book.buckets.find((b) => b.id === found.bucketId)
      if (!plan) throw new Error('Plan not found')

      let chain = spendStatusQuery.data?.status ?? null
      if (plan.id !== book.activeBucketId) {
        const stored = book.spendByBucket[plan.id]
        if (!stored) {
          chain = null
        } else {
          chain = await readSpendPermissionStatus(stored)
        }
      }
      const spenderConfigured = Boolean(
        spendActions.walletConfig.data?.spenderConfigured,
      )
      if (spenderConfigured && (!chain || !chain.isActive)) {
        throw tradeErrorBody('SPEND_LIMIT_EXPIRED')
      }
      const snap = snapshotFor(
        plan,
        book.trades,
        book.capSpendOffsetByBucket[plan.id] ?? 0n,
        usdcQuery.data?.balance,
        chain
          ? {
              authorized: chain.isActive && chain.remainingSpend > 0n,
              allowanceLeft: chain.remainingSpend,
            }
          : null,
      )
      if (!snap.authorized) {
        throw tradeErrorBody('SPEND_LIMIT_EXPIRED')
      }
      if (found.usdcAmount != null && found.usdcAmount > snap.allowanceLeft) {
        throw tradeErrorBody('SPEND_LIMIT_USED', {
          needMicro: found.usdcAmount.toString(),
          haveMicro: snap.allowanceLeft.toString(),
        })
      }
      const walletUsdc = usdcQuery.data?.balance
      if (found.action === 'buy' && found.usdcAmount != null && walletUsdc != null && walletUsdc < found.usdcAmount) {
        throw tradeErrorBody('USDC_LOW', {
          needMicro: found.usdcAmount.toString(),
          haveMicro: walletUsdc.toString(),
        })
      }

      if (found.action === 'sell') {
        const row = plan.allocations.find((a) => a.companyId === found.companyId)
        // Sells carry tokenAmount in micro-shares, the same unit as tokenHeld.
        const need = found.tokenAmount ?? 0n
        if (!row || row.tokenHeld < need) {
          throw new Error('Not enough shares to sell — buy first or dismiss')
        }
      }

      if (found.action === 'buy' && found.usdcAmount != null) {
        const row = plan.allocations.find((a) => a.companyId === found.companyId)
        if (!row || row.cashLeft < found.usdcAmount) {
          throw new Error('Not enough cash in this allocation to buy')
        }
      }

      lastSuggestion.current.set(key, found)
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
      // Best effort: the trade endpoint approves a suggestion it finds in the database
      // itself, so a save refused as out of date (another tab saved first) must not
      // stop the trade.
      await flushBook(approvedBook).catch((err) => {
        console.warn('[book] save before trade failed; executing anyway', err)
      })

      const execute = (headers: Record<string, string>) =>
        executeTradeOnchain(
          { userId: approvedBook.userId, intentKey: key },
          headers,
        )
      let result: Awaited<ReturnType<typeof executeTradeOnchain>>
      try {
        result = await execute(await authHeaders())
      } catch (err) {
        if (!isWalletAuthFailure(err)) throw err
        result = await execute(await signWalletSession())
      }

      const next = hydrateFromRecord(approvedBook.userId, result.record)
      if (approvedBook.quotes.length) {
        next.buckets = next.buckets.map((item) =>
          item.status === 'closed'
            ? item
            : markBucketNav(item, approvedBook.quotes),
        )
        next.bucket =
          next.buckets.find((item) => item.id === next.bucket.id) ??
          markBucketNav(next.bucket, approvedBook.quotes)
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
      } else if (result.failure) {
        toast.error(`${result.failure.message} Next: ${result.failure.next}.`, 'Trade stopped')
      } else if (
        result.intent.state === 'failed' ||
        result.intent.state === 'rejected'
      ) {
        toast.error('This trade could not be completed', 'Trade stopped')
      }
    } catch (err) {
      // Put the suggestion back so it can be approved again, instead of leaving it
      // stuck as "approved" with nothing running.
      const original = stateRef.current.intents.find((i) => i.key === key)
      if (original && original.state === 'created' && original.route === 'execute') {
        const before = lastSuggestion.current.get(key)
        if (before) {
          const reverted = { ...stateRef.current, intents: stateRef.current.intents.map((i) => (i.key === key ? before : i)) }
          stateRef.current = reverted
          setState(reverted)
        }
      }
      const known = tradeErrorFrom(err)
      if (known?.code === 'BOOK_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.book.state(stateRef.current.userId) })
      }
      toast.error(
        known ? `${known.message} Next: ${known.next}.` : humanizeError(err, 'Could not complete trade'),
        known ? 'Trade not sent' : 'Trade failed',
      )
    } finally {
      setBusyKey(null)
    }
  }, [
    queryClient,
    authHeaders,
    signWalletSession,
    flushBook,
    spendActions.walletConfig.data?.spenderConfigured,
    spendStatusQuery.data?.status,
    toast,
    usdcQuery.data?.balance,
  ])

  const setOnboarding = useCallback(
    async (patch: Partial<NonNullable<BookState['onboarding']>>) => {
      const prev = stateRef.current
      const next: BookState = {
        ...prev,
        onboarding: { tourSeenAt: null, ...prev.onboarding, ...patch },
      }
      stateRef.current = next
      setState(next)
      // Best effort: the tour still closes if the save fails; it just shows again next time.
      try {
        await flushBook(next)
      } catch (err) {
        const conflict =
          (err instanceof ApiError && err.status === 409) ||
          (err instanceof Error && /conflict|409|updated elsewhere/i.test(err.message))
        if (!conflict) {
          console.warn('[book] could not save onboarding state', err)
          return
        }
        try {
          const latest = await fetchBookState(next.userId, await authHeaders({ interactive: false }))
          if (latest?.updatedAt) bookUpdatedAtRef.current = latest.updatedAt
          await flushBook({ ...stateRef.current, onboarding: next.onboarding })
        } catch (retryErr) {
          console.warn('[book] could not save onboarding state', retryErr)
        }
      }
    },
    [authHeaders, flushBook],
  )

  const retryIntent = useCallback(async (key: string) => {
    setBusyKey(key)
    try {
      const userId = stateRef.current.userId
      const retry = (headers: Record<string, string>) =>
        retryTrade({ userId, intentKey: key }, headers)
      let res: Awaited<ReturnType<typeof retryTrade>>
      try {
        res = await retry(await authHeaders())
      } catch (err) {
        if (!isWalletAuthFailure(err)) throw err
        res = await retry(await signWalletSession())
      }
      toast.info(res.message, 'Deciding again')
      // The worker picks the job up within seconds; reload the book a little later
      // so a new suggestion shows without a manual refresh.
      for (const ms of [20_000, 60_000]) {
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.book.state(userId) })
        }, ms)
      }
    } catch (err) {
      const known = tradeErrorFrom(err)
      toast.error(known?.message ?? humanizeError(err, 'Could not retry this trade'), 'Retry failed')
    } finally {
      setBusyKey(null)
    }
  }, [authHeaders, queryClient, signWalletSession, toast])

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

        const pay = (headers: Record<string, string>) =>
          paidFetchMutation.mutateAsync({
            kind,
            symbol,
            payer: address ?? stateRef.current.userId,
            purpose: 'research',
            maxPriceMicro: usdcToMicro(0.2),
            budgetRemainingMicro: remaining,
            authHeaders: headers,
          })
        let paid: Awaited<ReturnType<typeof pay>>
        try {
          paid = await pay(await authHeaders())
        } catch (err) {
          if (!isWalletAuthFailure(err)) throw err
          paid = await pay(await signWalletSession())
        }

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
    [address, authHeaders, flushBook, paidFetchMutation, signWalletSession, toast],
  )

  const pendingApprovals = state.intents.filter(
    (i) => i.state === 'created' && i.route === 'suggest',
  ).length

  const priorities = derivePriorities({
    connected: Boolean(address),
    spendOnChain:
      Boolean(spendStatusQuery.data?.status?.isActive) ||
      state.buckets.some(
        (plan) =>
          plan.status === 'active' &&
          Boolean(plan.permission.hash) &&
          plan.permission.hash !== 'pending_onchain',
      ),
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
      selectBucket,
      setWatchedSymbols,
      setBucketAllocations,
      setPlanAssets,
      renewSpendPermission,
      pauseSpendPermission,
      createNewBucket,
      closeBucket,
      approveIntent,
      dismissPending,
      retryIntent,
      setOnboarding,
      runDataSpend,
      busyKey,
      chainUsdcBalance: usdcQuery.data?.balance ?? null,
      spendPermissionOnChain: Boolean(spendStatusQuery.data?.status?.isActive),
      x402SettlementLast,
      bookHydrating: Boolean(wagmiAddress) && !bookReady,
      walletAuthNeeded:
        Boolean(wagmiAddress) &&
        walletAuthBlocked &&
        bookStateQuery.error instanceof WalletAuthRequiredError,
      confirmWalletAuth,
      walletAuthSigning,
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
      selectBucket,
      setWatchedSymbols,
      setBucketAllocations,
      setPlanAssets,
      renewSpendPermission,
      pauseSpendPermission,
      createNewBucket,
      closeBucket,
      approveIntent,
      dismissPending,
      retryIntent,
      setOnboarding,
      runDataSpend,
      busyKey,
      authHeaders,
      confirmWalletAuth,
      walletAuthSigning,
      walletAuthBlocked,
      bookStateQuery.error,
      usdcQuery.data?.balance,
      spendStatusQuery.data?.status?.isActive,
      x402SettlementLast,
      bookReady,
      wagmiAddress,
    ],
  )

  return <BookContext.Provider value={value}>{children}</BookContext.Provider>
}

/** A trade error body thrown by our own checks or returned by the API. */
function tradeErrorFrom(err: unknown): TradeErrorBody | null {
  const body = err instanceof ApiError ? err.body : err
  if (body && typeof body === 'object' && 'code' in body && 'message' in body) {
    const code = (body as { code: unknown }).code
    if (isTradeErrorCode(code)) return body as TradeErrorBody
  }
  return null
}

export function useBook() {
  const ctx = useContext(BookContext)
  if (!ctx) throw new Error('useBook must be used within BookProvider')
  return ctx
}
