import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../lib/queryKeys'
import { fetchWalletConfig } from '../lib/walletApi'

export function useWalletConfig() {
  return useQuery({
    queryKey: queryKeys.wallet.config(),
    queryFn: fetchWalletConfig,
    staleTime: 60_000,
  })
}
