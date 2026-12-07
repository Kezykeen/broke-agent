import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAccount } from 'wagmi'
import { usdcToMicro } from '@broke-agent/x402'
import {
  bucketPermissionFromSpend,
  renewOnChainSpendPermission,
  revokeOnChainSpendPermission,
  type StoredSpendPermission,
} from '../lib/chain/spendPermission'
import { queryKeys } from '../lib/queryKeys'
import { useWalletConfig } from './useWalletConfig'

type ProviderLike = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
}

async function getBaseProvider(
  connector: ReturnType<typeof useAccount>['connector'],
): Promise<ProviderLike> {
  if (!connector) throw new Error('Connect Base Account first')
  const provider = (await connector.getProvider()) as ProviderLike | undefined
  if (!provider?.request) {
    throw new Error('Base Account provider unavailable')
  }
  return provider
}

export function useSpendPermissionActions(_bucketId: string) {
  const { address, connector, chainId } = useAccount()
  const walletConfig = useWalletConfig()
  const qc = useQueryClient()

  const renew = useMutation({
    mutationFn: async (input: { usdcCapUsdc: number; periodDays: number }) => {
      if (!address) throw new Error('Connect Base Account first')
      const cfg = walletConfig.data
      if (!cfg?.spenderConfigured || !cfg.spender) {
        throw new Error(
          'Spender not configured — set SPENDER_ADDRESS (or VITE_SPENDER_ADDRESS) for on-chain spend permissions',
        )
      }
      const provider = await getBaseProvider(connector)
      const permission = (await renewOnChainSpendPermission({
        account: address,
        spender: cfg.spender,
        token: cfg.usdc,
        chainId: chainId ?? cfg.chainId,
        allowance: usdcToMicro(input.usdcCapUsdc),
        periodInDays: Math.max(1, input.periodDays),
        provider: provider as never,
      })) as StoredSpendPermission

      return {
        permission,
        bucketPermission: bucketPermissionFromSpend(permission, [
          'trade:nvda',
          'trade:aapl',
          'trade:msft',
          'trade:meta',
        ]),
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.wallet.all })
    },
  })

  const revoke = useMutation({
    mutationFn: async (permission: StoredSpendPermission) => {
      if (!address) throw new Error('Connect Base Account first')
      const provider = await getBaseProvider(connector)
      return revokeOnChainSpendPermission({
        permission: permission as never,
        provider: provider as never,
      })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.wallet.all })
    },
  })

  return { renew, revoke, walletConfig }
}
