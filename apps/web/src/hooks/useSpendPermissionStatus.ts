import { useQuery } from '@tanstack/react-query'
import { useAccount } from 'wagmi'
import {
  readSpendPermissionStatus,
  type StoredSpendPermission,
} from '../lib/chain/spendPermission'
import { queryKeys } from '../lib/queryKeys'

export function useSpendPermissionStatus(
  _bucketId: string,
  stored: StoredSpendPermission | null,
) {
  const { address, isConnected } = useAccount()

  return useQuery({
    queryKey: queryKeys.wallet.spendPermission(
      address,
      stored?.permissionHash ?? stored?.signature?.slice(0, 18),
    ),
    enabled: Boolean(isConnected && address && stored),
    queryFn: async () => {
      if (!stored) throw new Error('no stored spend permission')
      const status = await readSpendPermissionStatus(stored)
      return { permission: stored, status }
    },
    staleTime: 10_000,
    refetchInterval: 20_000,
  })
}
