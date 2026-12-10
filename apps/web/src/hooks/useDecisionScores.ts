import { useQuery } from '@tanstack/react-query'
import { fetchScores } from '../lib/insightsApi'
import { queryKeys } from '../lib/queryKeys'

export function useDecisionScores(
  userId: string | undefined,
  authHeaders: (() => Promise<Record<string, string>>) | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.insights.scores(userId ?? ''),
    queryFn: async () => {
      if (!userId || !authHeaders) throw new Error('wallet required')
      const headers = await authHeaders()
      return fetchScores(userId, headers)
    },
    enabled: Boolean(userId && authHeaders && enabled),
    staleTime: 30_000,
    refetchInterval: 2 * 60_000,
    retry: 1,
  })
}
