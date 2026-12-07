import { useQuery } from '@tanstack/react-query'
import { useAccount, useConfig } from 'wagmi'
import { readContract } from 'wagmi/actions'
import { queryKeys } from '../lib/queryKeys'
import { usdcAbi, usdcForChain } from '../lib/chain/usdc'
import { useWalletConfig } from './useWalletConfig'

export function useUsdcBalance() {
  const { address, chainId, isConnected } = useAccount()
  const config = useConfig()
  const walletConfig = useWalletConfig()

  const token = (walletConfig.data?.usdc ??
    (chainId ? usdcForChain(chainId) : undefined)) as `0x${string}` | undefined

  return useQuery({
    queryKey: queryKeys.wallet.usdc(address, chainId),
    enabled: Boolean(isConnected && address && token && chainId),
    queryFn: async () => {
      if (!address || !token || !chainId) {
        throw new Error('wallet not ready for USDC balance')
      }
      const balance = await readContract(config, {
        abi: usdcAbi,
        address: token,
        functionName: 'balanceOf',
        args: [address],
        chainId: chainId as 8453 | 84532,
      })
      return {
        balance: balance as bigint,
        token,
        chainId,
        asOf: new Date().toISOString(),
      }
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  })
}
