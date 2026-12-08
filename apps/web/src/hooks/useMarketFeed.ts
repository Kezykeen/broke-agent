import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { setLiveSpots } from '@broke-agent/executor'
import { fetchMarketBootstrap } from '../lib/marketApi'
import { queryKeys } from '../lib/queryKeys'

/** Live Yahoo/SEC bootstrap for the wallet's watched symbol list. */
export function useMarketFeed(symbols: string[], enabled = true) {
  const keySymbols = [...symbols].map((s) => s.toUpperCase()).sort()
  return useQuery({
    queryKey: queryKeys.market.bootstrap(keySymbols),
    enabled: enabled && keySymbols.length > 0,
    queryFn: async () => {
      const data = await fetchMarketBootstrap(keySymbols)
      const spots: Record<string, number> = {}
      for (const q of data.quotes) spots[q.companyId] = q.price
      setLiveSpots(spots)
      return data
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  })
}
