import { useQuery } from '@tanstack/react-query'
import { companyIdsForSymbols } from '../data/companies'
import { fetchResearchSignals } from '../lib/insightsApi'
import { queryKeys } from '../lib/queryKeys'

export function useResearchSignals(watchedSymbols: string[]) {
  const companyIds = companyIdsForSymbols(watchedSymbols)
  return useQuery({
    queryKey: queryKeys.insights.research(companyIds),
    queryFn: () => fetchResearchSignals(companyIds),
    enabled: companyIds.length > 0,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  })
}
