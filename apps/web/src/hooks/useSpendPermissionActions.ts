import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAccount, useSwitchChain } from 'wagmi'
import { base } from 'wagmi/chains'
import { usdcToMicro } from '@broke-agent/x402'
import { companyIdsForSymbols } from '../data/companies'
import {
  bucketPermissionFromSpend,
  renewOnChainSpendPermission,
  revokeOnChainSpendPermission,
  type StoredSpendPermission,
} from '../lib/chain/spendPermission'
import { connectorSupportsSpendLimits } from '../functions/walletConnectors'
import { queryKeys } from '../lib/queryKeys'
import { useWalletConfig } from './useWalletConfig'

const SPEND_WALLET_REQUIRED =
  'Spend limits need Base Account — disconnect, then reconnect with Base Account (not Phantom/MetaMask)'

type ProviderLike = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
}

async function getBaseProvider(
  connector: ReturnType<typeof useAccount>['connector'],
): Promise<ProviderLike> {
  if (!connector) throw new Error('Connect your wallet first')
  const provider = (await connector.getProvider()) as ProviderLike | undefined
  if (!provider?.request) {
    throw new Error('Wallet isn’t ready — try again')
  }
  return provider
}

export function useSpendPermissionActions(
  _bucketId: string,
  watchedSymbols: string[] = [],
) {
  const { address, connector, chainId } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const walletConfig = useWalletConfig()
  const qc = useQueryClient()

  const renew = useMutation({
    mutationFn: async (input: { usdcCapUsdc: number; periodDays: number }) => {
      if (!address) throw new Error('Connect your wallet first')
      if (!connectorSupportsSpendLimits(connector)) {
        throw new Error(SPEND_WALLET_REQUIRED)
      }
      const cfg = walletConfig.data
      if (!cfg?.spenderConfigured || !cfg.spender) {
        throw new Error(
          'Spend limits aren’t available yet — try again later',
        )
      }
      // Base Account (keys.coinbase.com) refuses spend grants on Sepolia for many wallets.
      if (cfg.network === 'base-sepolia' || cfg.chainId === 84532) {
        throw new Error(
          'Spend limits need Base mainnet — restart the app with APP_NETWORK=base',
        )
      }
      const targetChainId =
        cfg.chainId === 84532 ? (84532 as const) : base.id
      if (chainId !== targetChainId) {
        try {
          await switchChainAsync({ chainId: targetChainId })
        } catch {
          throw new Error(
            'Switch your wallet to Base mainnet, then try renew again',
          )
        }
      }
      const provider = await getBaseProvider(connector)
      let permission: StoredSpendPermission
      try {
        permission = (await renewOnChainSpendPermission({
          account: address,
          spender: cfg.spender,
          token: cfg.usdc,
          chainId: targetChainId,
          allowance: usdcToMicro(input.usdcCapUsdc),
          periodInDays: Math.max(1, input.periodDays),
          provider: provider as never,
        })) as StoredSpendPermission
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/not supported|sepolia|84532/i.test(msg)) {
          throw new Error(
            'Spend limits need Base mainnet — switch the app to Base and try again',
          )
        }
        if (/missing or invalid parameters|unauthorized|method not found/i.test(msg)) {
          throw new Error(SPEND_WALLET_REQUIRED)
        }
        throw err instanceof Error ? err : new Error(msg || 'Spend renew failed')
      }

      const tokenPermissions = companyIdsForSymbols(watchedSymbols).map(
        (id) => `trade:${id}`,
      )

      return {
        permission,
        bucketPermission: bucketPermissionFromSpend(
          permission,
          tokenPermissions.length
            ? tokenPermissions
            : ['trade:nvda', 'trade:aapl', 'trade:msft', 'trade:meta'],
        ),
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.wallet.all })
    },
  })

  const revoke = useMutation({
    mutationFn: async (permission: StoredSpendPermission) => {
      if (!address) throw new Error('Connect your wallet first')
      if (!connectorSupportsSpendLimits(connector)) {
        throw new Error(SPEND_WALLET_REQUIRED)
      }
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

  return {
    renew,
    revoke,
    walletConfig,
    spendCapable: connectorSupportsSpendLimits(connector),
  }
}
