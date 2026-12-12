import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ChartRange } from '@broke-agent/marketdata'
import { fetchMarketSeries } from '../lib/marketApi'
import { queryKeys } from '../lib/queryKeys'

/** Price index for the watched stocks over the chosen timeline. */
export function useMarketSeries(symbols: string[], range: ChartRange, enabled = true) {
  const keySymbols = [...symbols].map((s) => s.toUpperCase()).sort()
  const intraday = range === '1d' || range === '1w'
  return useQuery({
    queryKey: queryKeys.market.series(keySymbols, range),
    enabled: enabled && keySymbols.length > 0,
    queryFn: () => fetchMarketSeries(keySymbols, range),
    staleTime: intraday ? 60_000 : 5 * 60_000,
    refetchInterval: range === '1d' ? 60_000 : false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  })
}
