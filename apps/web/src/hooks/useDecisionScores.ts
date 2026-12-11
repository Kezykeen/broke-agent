import { useQuery } from '@tanstack/react-query'
import { fetchScores } from '../lib/insightsApi'
import { queryKeys } from '../lib/queryKeys'
import {
  peekWalletAuthHeaders,
  WalletAuthRequiredError,
} from '../lib/walletAuth'

export function useDecisionScores(
  userId: string | undefined,
  authHeaders:
    | ((opts?: { interactive?: boolean }) => Promise<Record<string, string>>)
    | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.insights.scores(userId ?? ''),
    queryFn: async () => {
      if (!userId || !authHeaders) throw new Error('wallet required')
      const headers = await authHeaders({ interactive: false })
      return fetchScores(userId, headers)
    },
    enabled: Boolean(userId && authHeaders && enabled),
    staleTime: 30_000,
    refetchInterval: () =>
      userId && peekWalletAuthHeaders(userId) ? 2 * 60_000 : false,
    retry: (count, err) => {
      if (err instanceof WalletAuthRequiredError) return false
      return count < 1
    },
  })
}
