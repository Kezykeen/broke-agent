import type { OrderIntent } from '@broke-agent/contracts'
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  http,
  type Hex,
} from 'viem'
import { nonceManager, privateKeyToAccount } from 'viem/accounts'
import type { SettlementAdapter } from './execute.ts'
import {
  executionChain,
  executionRpcUrl,
  executionUsdc,
  spenderPrivateKey,
  swapFeeTier,
  swapRouterAddress,
} from './chainEnv.ts'

const swapRouterAbi = [
  {
    type: 'function',
    name: 'exactInputSingle',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'recipient', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOutMinimum', type: 'uint256' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' },
        ],
      },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
] as const

export type SettleContext = {
  userId: string
  spendPermission: unknown | null
}

export type OnchainSettlementDeps = {
  resolveToken: (companyId: string) => Promise<{
    address: `0x${string}`
    decimals: number
  } | null>
}

/**
 * Settlement path:
 * 1. Pull funds via Base Account spend permission (`prepareSpendCallData`)
 * 2. Swap on Uniswap V3 SwapRouter02 into the user's wallet
 *
 * Fail closed without SPENDER_PRIVATE_KEY, router, token row, or spend permission.
 */
export function createOnchainSettlement(
  deps: OnchainSettlementDeps,
): (
  intent: OrderIntent,
  ctx: SettleContext,
) => Promise<{ txHash: string; userOpHash: string }> {
  return async (intent, ctx) => {
    const pk = spenderPrivateKey()
    if (!pk) {
      throw new Error(
        'SPENDER_PRIVATE_KEY is not set — cannot settle trades on-chain',
      )
    }
    const router = swapRouterAddress()
    if (!router) {
      throw new Error(
        'SWAP_ROUTER_ADDRESS is not set — required on Base Sepolia (optional override on mainnet)',
      )
    }
    if (intent.action === 'hold') {
      throw new Error('hold intents cannot settle')
    }
    const amountIn = intent.usdcAmount ?? 0n
    if (intent.action === 'buy' && amountIn <= 0n) {
      throw new Error('buy intent missing usdcAmount')
    }

    const token = await deps.resolveToken(intent.companyId)
    if (!token) {
      throw new Error(
        `No tokenized stock address for ${intent.companyId} — run universe.build`,
      )
    }
    if (!ctx.userId || !/^0x[a-fA-F0-9]{40}$/i.test(ctx.userId)) {
      throw new Error('user wallet required for settlement')
    }
    if (!ctx.spendPermission) {
      throw new Error(
        'No spend permission on the book — renew spend in Wallet before trading',
      )
    }

    // Count nonces locally: the load-balanced RPC can hand back a stale nonce
    // between our own back-to-back transactions.
    const account = privateKeyToAccount(pk, { nonceManager })
    const chain = executionChain()
    const rpc = executionRpcUrl()
    const usdc = executionUsdc()
    const user = ctx.userId.toLowerCase() as `0x${string}`

    const publicClient = createPublicClient({ chain, transport: http(rpc) })
    const walletClient = createWalletClient({
      account,
      chain,
      transport: http(rpc),
    })

    const { prepareSpendCallData } = await import(
      '@base-org/account/spend-permission'
    )
    const spendAmount =
      intent.action === 'buy' ? amountIn : (intent.tokenAmount ?? 0n)
    if (spendAmount <= 0n) {
      throw new Error('settle amount must be > 0')
    }

    const spendCalls = await prepareSpendCallData(
      ctx.spendPermission as Parameters<typeof prepareSpendCallData>[0],
      spendAmount,
      account.address,
      { rpcUrl: rpc },
    )

    let lastTx: Hex = '0x'
    for (const call of spendCalls) {
      // The public Base RPC is load-balanced: right after the permission is
      // claimed, the next call's gas estimate can hit a node that hasn't seen
      // that block yet and "revert". Wait and retry a few times before failing.
      for (let attempt = 1; ; attempt++) {
        try {
          lastTx = await walletClient.sendTransaction({
            to: call.to,
            data: call.data,
            value: call.value ?? 0n,
            chain,
            account,
          })
          break
        } catch (err) {
          if (attempt >= 4 || !/execution reverted/i.test(String(err))) throw err
          await new Promise((r) => setTimeout(r, 2000 * attempt))
        }
      }
      await publicClient.waitForTransactionReceipt({ hash: lastTx })
    }

    const fees = swapFeeTier()
    let swapHash: Hex | null = null
    let lastErr: Error | null = null

    if (intent.action === 'buy') {
     try {
      const approveHash = await walletClient.writeContract({
        address: usdc,
        abi: erc20Abi,
        functionName: 'approve',
        args: [router, amountIn],
        chain,
        account,
      })
      await publicClient.waitForTransactionReceipt({ hash: approveHash })

      for (const fee of fees) {
        try {
          const data = encodeFunctionData({
            abi: swapRouterAbi,
            functionName: 'exactInputSingle',
            args: [
              {
                tokenIn: usdc,
                tokenOut: token.address,
                fee,
                recipient: user,
                amountIn,
                amountOutMinimum: 0n,
                sqrtPriceLimitX96: 0n,
              },
            ],
          })
          swapHash = await walletClient.sendTransaction({
            to: router,
            data,
            value: 0n,
            chain,
            account,
          })
          const receipt = await publicClient.waitForTransactionReceipt({ hash: swapHash })
          if (receipt.status !== 'success') {
            swapHash = null
            throw new Error(`swap reverted on fee tier ${fee}`)
          }
          lastErr = null
          break
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err))
        }
      }
     } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err))
     }
      if (!swapHash) {
        // The USDC was already pulled from the user's wallet. Never leave it
        // in the server wallet: send it straight back, then report the failure.
        let refund = 'refund failed, admin must return it'
        try {
          const refundHash = await walletClient.writeContract({
            address: usdc,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [user, amountIn],
            chain,
            account,
          })
          await publicClient.waitForTransactionReceipt({ hash: refundHash })
          refund = `refunded to your wallet (${refundHash})`
        } catch {
          /* keep the message above */
        }
        throw new Error(
          `swap failed after the USDC was taken; ${refund}. Cause: ${lastErr?.message ?? 'unknown'}`,
        )
      }
    } else {
      const tokenAmount = intent.tokenAmount ?? 0n
      const approveHash = await walletClient.writeContract({
        address: token.address,
        abi: erc20Abi,
        functionName: 'approve',
        args: [router, tokenAmount],
        chain,
        account,
      })
      await publicClient.waitForTransactionReceipt({ hash: approveHash })

      for (const fee of fees) {
        try {
          const data = encodeFunctionData({
            abi: swapRouterAbi,
            functionName: 'exactInputSingle',
            args: [
              {
                tokenIn: token.address,
                tokenOut: usdc,
                fee,
                recipient: user,
                amountIn: tokenAmount,
                amountOutMinimum: 0n,
                sqrtPriceLimitX96: 0n,
              },
            ],
          })
          swapHash = await walletClient.sendTransaction({
            to: router,
            data,
            value: 0n,
            chain,
            account,
          })
          await publicClient.waitForTransactionReceipt({ hash: swapHash })
          lastErr = null
          break
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err))
        }
      }
    }

    if (!swapHash) {
      throw lastErr ?? new Error('Uniswap swap failed on all fee tiers')
    }

    return {
      txHash: swapHash,
      userOpHash: `spend_${intent.key}`,
    }
  }
}

export function bindSettlement(
  settle: ReturnType<typeof createOnchainSettlement>,
  ctx: SettleContext,
): SettlementAdapter {
  return (intent) => settle(intent, ctx)
}
