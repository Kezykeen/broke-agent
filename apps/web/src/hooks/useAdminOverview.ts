import { useQuery } from '@tanstack/react-query'
import { fetchAdminOverview } from '../lib/adminApi'
import { queryKeys } from '../lib/queryKeys'

/** Admin snapshot, refreshed every 30s while the admin page is open. */
export function useAdminOverview(
  userId: string | undefined,
  authHeaders: (() => Promise<Record<string, string>>) | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.admin.overview(userId ?? ''),
    queryFn: async () => {
      if (!authHeaders) throw new Error('wallet required')
      return fetchAdminOverview(await authHeaders())
    },
    enabled: Boolean(userId && authHeaders && enabled),
    refetchInterval: 30_000,
    staleTime: 10_000,
    retry: 1,
  })
}
