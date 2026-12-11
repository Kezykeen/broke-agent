import { useQuery } from '@tanstack/react-query'
import { fetchAdminOverview } from '../lib/adminApi'
import { queryKeys } from '../lib/queryKeys'
import {
  peekWalletAuthHeaders,
  WalletAuthRequiredError,
} from '../lib/walletAuth'

/** Admin snapshot, refreshed every 30s while the admin page is open. */
export function useAdminOverview(
  userId: string | undefined,
  authHeaders:
    | ((opts?: { interactive?: boolean }) => Promise<Record<string, string>>)
    | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.admin.overview(userId ?? ''),
    queryFn: async () => {
      if (!authHeaders) throw new Error('wallet required')
      return fetchAdminOverview(await authHeaders({ interactive: false }))
    },
    enabled: Boolean(userId && authHeaders && enabled),
    refetchInterval: () =>
      userId && peekWalletAuthHeaders(userId) ? 30_000 : false,
    staleTime: 10_000,
    retry: (count, err) => {
      if (err instanceof WalletAuthRequiredError) return false
      return count < 1
    },
  })
}
