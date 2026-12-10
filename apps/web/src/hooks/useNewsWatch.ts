import { useQuery } from '@tanstack/react-query'
import { companyIdsForSymbols } from '../data/companies'
import { fetchNewsWatch } from '../lib/insightsApi'
import { queryKeys } from '../lib/queryKeys'

export function useNewsWatch(watchedSymbols: string[]) {
  const companyIds = companyIdsForSymbols(watchedSymbols)
  return useQuery({
    queryKey: queryKeys.insights.newsWatch(companyIds),
    queryFn: () => fetchNewsWatch(companyIds),
    enabled: companyIds.length > 0,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  })
}
