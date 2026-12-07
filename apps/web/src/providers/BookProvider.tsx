import {
  createContext,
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
  applyTradeToBucket,
  approveForExecution,
  dismissIntent,
  executeIntent,
  getWalletSnapshot,
  sharesForUsdc,
  spentAgainstCap,
} from '@broke-agent/executor'
import { BudgetTracker, usdcToMicro } from '@broke-agent/x402'
import { createBucket } from '@broke-agent/contracts'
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
import { queryKeys } from '../lib/queryKeys'
import { useToast } from './ToastProvider'
import {
  companyIdsForSymbols,
  normalizeWatchedSymbols,
} from '../data/companies'
import { derivePriorities, emptyBookState } from '../functions/emptyBook'
import {
  allocationCompanyIdsMatch,
  applyAllocationPcts,
  syncAllocationsToSymbols,
} from '../functions/syncBucketAllocations'
import type { BookState } from './bookTypes'

type BookContextValue = BookState & {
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
  runDataSpend: (kind: 'quote' | 'cast' | 'filing' | 'metrics') => Promise<void>
  topUpBudget: (usdc: number) => void
  busyKey: string | null
  chainUsdcBalance: bigint | null
  spendPermissionOnChain: boolean
  x402SettlementLast: 'cdp' | 'offchain-budget' | null
  bookHydrating: boolean
}

const BookContext = createContext<BookContextValue | null>(null)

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
  return {
    ...local,
    allowanceLeft: chainAllowance.allowanceLeft,
    // Chain remainingSpend is SoT when a signed permission exists
    authorized:
      bucket.status === 'active' &&
      chainAllowance.authorized &&
      chainAllowance.allowanceLeft > 0n,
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
    marketStatus: 'idle',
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
  const { address: wagmiAddress } = useAccount()
  const queryClient = useQueryClient()
  const usdcQuery = useUsdcBalance()
  const paidFetchMutation = usePaidFetchMutation()
  const toast = useToast()

  // Always lowercase so save/load hit the same server key as the wallet
  const userId = (wagmiAddress ?? 'anon').toLowerCase()
  const [address, setAddress] = useState<string | undefined>(wagmiAddress)
  const [state, setState] = useState<BookState>(() => initialState(userId))
  const marketQuery = useMarketFeed(state.watchedSymbols)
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

  const bookStateQuery = useQuery({
    queryKey: queryKeys.book.state(userId),
    queryFn: () => fetchBookState(userId),
    staleTime: 0,
    enabled: Boolean(wagmiAddress),
  })

  const spendActions = useSpendPermissionActions(state.bucket.id)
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
        throw new Error('Connect a wallet before saving book state')
      }
      const payload = {
        ...durableFromBook(book),
        userId: id,
        watchedSymbols: normalizeWatchedSymbols(book.watchedSymbols),
      }
      const record = await putBookState(payload)
      queryClient.setQueryData(queryKeys.book.state(id), record)
      return record
    },
    [queryClient, wagmiAddress],
  )

  // Switch wallet scope immediately — never keep writing under the previous id
  useEffect(() => {
    activeUserRef.current = userId
    hydratedUserRef.current = null
    setAddress(wagmiAddress)
    const next = initialState(userId)
    stateRef.current = next
    budgetRef.current = new BudgetTracker(next.budget.total, next.budget.spent)
    setState(next)
  }, [userId, wagmiAddress])

  // Hydrate from /api/book/state once the wallet query settles
  useEffect(() => {
    if (!wagmiAddress) return
    if (bookStateQuery.isPending || bookStateQuery.isFetching) return
    if (hydratedUserRef.current === userId) return
    if (activeUserRef.current !== userId) return

    const record = bookStateQuery.data
    const next = record
      ? hydrateFromRecord(userId, record)
      : initialState(userId)
    budgetRef.current = new BudgetTracker(next.budget.total, next.budget.spent)
    hydratedUserRef.current = userId
    stateRef.current = next
    setState({
      ...next,
      snapshot: snapshotFor(
        next.bucket,
        next.trades,
        next.capSpendOffset ?? 0n,
        usdcQuery.data?.balance,
      ),
    })
  }, [
    userId,
    wagmiAddress,
    bookStateQuery.data,
    bookStateQuery.dataUpdatedAt,
    bookStateQuery.isPending,
    bookStateQuery.isFetching,
    usdcQuery.data?.balance,
  ])

  // Refresh snapshot when live USDC updates for the connected wallet
  useEffect(() => {
    const balance = usdcQuery.data?.balance
    if (balance == null) return
    setState((prev) => ({
      ...prev,
      snapshot: snapshotFor(
        prev.bucket,
        prev.trades,
        prev.capSpendOffset ?? 0n,
        balance,
      ),
    }))
  }, [usdcQuery.data?.balance])

  // Apply react-query market bootstrap into book state
  useEffect(() => {
    if (marketQuery.isFetching && !marketQuery.data) {
      setState((prev) => ({
        ...prev,
        marketStatus: prev.marketStatus === 'live' ? 'live' : 'loading',
        marketError: null,
      }))
      return
    }
    if (marketQuery.isError) {
      const msg =
        marketQuery.error instanceof Error
          ? marketQuery.error.message
          : 'market feed failed'
      setState((prev) => ({
        ...prev,
        marketStatus: 'error',
        marketError: msg,
      }))
      if (marketErrorToasted.current !== msg) {
        marketErrorToasted.current = msg
        toast.error(msg, 'Market feed')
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
    marketQuery.data,
    marketQuery.isError,
    marketQuery.isFetching,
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
        toast.error(
          err instanceof Error ? err.message : 'failed to save bucket',
          'Save failed',
        )
        throw err
      }
    },
    [flushBook, toast, usdcQuery.data?.balance],
  )

  const setWatchedSymbols = useCallback(
    async (symbols: string[]) => {
      if (!wagmiAddress) {
        throw new Error('Connect a wallet before saving listen prefs')
      }
      if (hydratedUserRef.current !== userId) {
        throw new Error('Still loading your book from the server')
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
          `Listening on ${watchedSymbols.length} symbol${watchedSymbols.length === 1 ? '' : 's'}`,
          'Listen list saved',
        )
        await queryClient.invalidateQueries({ queryKey: queryKeys.market.all })
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'failed to save listen list',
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
        throw new Error('Still loading your book from the server')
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
        toast.success('Bucket weights saved for this wallet', 'Allocations')
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'failed to save allocations',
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
        await flushBook(next)
        toast.success(
          `Cap ${input.usdcCapUsdc} USDC · ${input.periodDays}d period signed on-chain`,
          'Spend permission renewed',
        )
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'renew spend permission failed',
          'Renew failed',
        )
        throw err
      } finally {
        setBusyKey(null)
      }
    },
    [flushBook, spendActions.renew, toast, usdcQuery.data?.balance],
  )

  const pauseSpendPermission = useCallback(async () => {
    setBusyKey('pause')
    try {
      const permission = spendStatusQuery.data?.permission
      if (!permission) {
        const prev = stateRef.current
        const nextStatus =
          prev.bucket.status === 'active' ? 'paused' : 'active'
        const bucket = {
          ...prev.bucket,
          status: nextStatus,
        } as Bucket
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
        await flushBook(next)
        toast.info(
          nextStatus === 'paused'
            ? 'Bucket marked paused (book preference — no on-chain permission to revoke)'
            : 'Bucket marked active (book preference)',
          'Bucket status',
        )
        return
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
        toast.success('On-chain spend permission revoked', 'Spend paused')
      } else {
        throw new Error(
          'Resume requires Renew permission — revoked spend permissions cannot be reactivated',
        )
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'pause/resume spend permission failed',
        'Spend permission',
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
          `“${input.name}” saved on server — renew spend permission to authorize on-chain`,
          'Bucket minted',
        )
        void refreshMarket()
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'failed to mint bucket',
          'Mint failed',
        )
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
      if (!found) throw new Error('intent not found')

      const chain = spendStatusQuery.data?.status
      const spenderConfigured = Boolean(
        spendActions.walletConfig.data?.spenderConfigured,
      )
      if (spenderConfigured && (!chain || !chain.isActive)) {
        throw new Error(
          'on-chain spend permission required — connect Base and Renew in Wallet',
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
        throw new Error('spend permission locked — renew in Wallet')
      }
      if (found.usdcAmount != null && found.usdcAmount > snap.allowanceLeft) {
        throw new Error(
          `intent ${Number(found.usdcAmount) / 1e6} USDC exceeds remaining cap ${Number(snap.allowanceLeft) / 1e6}`,
        )
      }

      if (found.action === 'sell') {
        const row = book.bucket.allocations.find((a) => a.companyId === found.companyId)
        const need = sharesForUsdc(found.companyId, found.usdcAmount ?? 0n)
        if (!row || row.tokenHeld < need) {
          throw new Error('insufficient token inventory for sell — buy first or dismiss')
        }
      }

      if (found.action === 'buy' && found.usdcAmount != null) {
        const row = book.bucket.allocations.find((a) => a.companyId === found.companyId)
        if (!row || row.cashLeft < found.usdcAmount) {
          throw new Error('insufficient cash in allocation line for buy')
        }
      }

      const working = approveForExecution(found)

      setState((prev) => ({
        ...prev,
        intents: prev.intents.map((i) => (i.key === key ? working : i)),
      }))

      // Book fill until tokenized stock router ships — never invent 0x hashes
      const result = await executeIntent(working, {
        delayMs: 260,
        requireOnchain: false,
        onProgress: (intent) => {
          setState((prev) => ({
            ...prev,
            intents: prev.intents.map((i) => (i.key === key ? intent : i)),
          }))
        },
      })

      const prev = stateRef.current
      const trades = result.trade ? [result.trade, ...prev.trades] : prev.trades
      let bucket =
        result.trade && result.intent.state === 'confirmed'
          ? applyTradeToBucket(prev.bucket, result.trade)
          : prev.bucket
      if (prev.quotes.length) bucket = markBucketNav(bucket, prev.quotes)
      const next: BookState = {
        ...prev,
        bucket,
        intents: prev.intents.map((i) => (i.key === key ? result.intent : i)),
        trades,
        snapshot: snapshotFor(
          bucket,
          trades,
          prev.capSpendOffset,
          usdcQuery.data?.balance,
        ),
      }
      stateRef.current = next
      setState(next)
      await flushBook(next)
      if (result.intent.state === 'confirmed') {
        toast.success(
          result.settlement === 'book'
            ? 'Book fill recorded — tokenized stock router pending'
            : 'Trade settled on-chain',
          'Intent executed',
        )
      } else if (result.intent.state === 'failed' || result.intent.state === 'rejected') {
        toast.error(
          result.intent.trace.at(-1) ?? 'Intent did not settle',
          'Execution stopped',
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'execution failed', 'Execution failed')
    } finally {
      setBusyKey(null)
    }
  }, [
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
          err instanceof Error ? err.message : 'failed to persist book',
          'Save failed',
        )
      })
    },
    [flushBook, toast],
  )

  const runDataSpend = useCallback(
    async (kind: 'quote' | 'cast' | 'filing' | 'metrics') => {
      setBusyKey(`spend:${kind}`)
      try {
        const symbol =
          stateRef.current.quotes[0]?.symbol ??
          stateRef.current.bucket.allocations[0]?.companyId.toUpperCase() ??
          'NVDA'
        const purpose =
          kind === 'cast' || kind === 'filing' ? 'listening' : 'research'
        const remaining = await budgetRef.current.remaining('data')

        const paid = await paidFetchMutation.mutateAsync({
          kind,
          symbol,
          payer: address ?? stateRef.current.userId,
          purpose,
          maxPriceMicro: usdcToMicro(0.2),
          budgetRemainingMicro: remaining,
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
          `${kind} · ${paid.settlement} · −${Number(paid.receipt.amount) / 1e6} USDC`,
          'paidFetch settled',
        )
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'paid fetch failed',
          'paidFetch failed',
        )
      } finally {
        setBusyKey(null)
      }
    },
    [address, flushBook, paidFetchMutation, toast],
  )

  const topUpBudget = useCallback(
    (usdc: number) => {
      budgetRef.current.topUp(usdcToMicro(usdc))
      const prev = stateRef.current
      const next: BookState = {
        ...prev,
        budget: budgetRef.current.snapshot(),
      }
      stateRef.current = next
      setState(next)
      void flushBook(next).catch((err) => {
        toast.error(
          err instanceof Error ? err.message : 'failed to persist budget',
          'Save failed',
        )
      })
      toast.success(`+${usdc} USDC added to data budget`, 'Budget topped up')
    },
    [flushBook, toast],
  )

  const pendingApprovals = state.intents.filter(
    (i) => i.state === 'created' && i.route === 'suggest',
  ).length

  const priorities = derivePriorities({
    connected: Boolean(address),
    spendOnChain: Boolean(spendStatusQuery.data?.status?.isActive),
    budgetRemaining: state.budget.remaining,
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
      topUpBudget,
      busyKey,
      chainUsdcBalance: usdcQuery.data?.balance ?? null,
      spendPermissionOnChain: Boolean(spendStatusQuery.data?.status?.isActive),
      x402SettlementLast,
      bookHydrating:
        Boolean(wagmiAddress) && hydratedUserRef.current !== userId,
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
      topUpBudget,
      busyKey,
      usdcQuery.data?.balance,
      spendStatusQuery.data?.status?.isActive,
      x402SettlementLast,
      bookStateQuery.isPending,
      userId,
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
