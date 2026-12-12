import { TradeError, type OrderIntent } from '@broke-agent/contracts'
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  http,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import type { SettlementAdapter } from './execute.ts'
import { assertGas, assertSpendPermission, assertUsdc } from './preflight.ts'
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
  /** Called after each transaction lands, so the trade leaves a trail of hashes. */
  onStep?: (step: 'spend' | 'approve' | 'swap' | 'refund', txHash: string) => void
}

export type OnchainSettlementDeps = {
  resolveToken: (companyId: string) => Promise<{
    address: `0x${string}`
    decimals: number
  } | null>
  /** Throws PRICE_STALE when the newest price for the stock is too old. */
  checkPrice?: (companyId: string) => Promise<void>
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
      throw new TradeError(
        'SPEND_LIMIT_EXPIRED',
        'No spend permission on the book — renew spend in Wallet before trading',
      )
    }

    const account = privateKeyToAccount(pk)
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

    // Pre-trade checks: a failed one is a named error and nothing is sent.
    await deps.checkPrice?.(intent.companyId)
    if (intent.action === 'buy') {
      await assertSpendPermission(ctx.spendPermission, amountIn)
      await assertUsdc(user, amountIn, publicClient as never)
    }
    await assertGas(publicClient as never)

    const spendCalls = await prepareSpendCallData(
      ctx.spendPermission as Parameters<typeof prepareSpendCallData>[0],
      spendAmount,
      account.address,
      { rpcUrl: rpc },
    )

    let lastTx: Hex = '0x'
    for (const call of spendCalls) {
      lastTx = await walletClient.sendTransaction({
        to: call.to,
        data: call.data,
        value: call.value ?? 0n,
        chain,
        account,
      })
      await publicClient.waitForTransactionReceipt({ hash: lastTx })
      ctx.onStep?.('spend', lastTx)
    }

    const fees = swapFeeTier()
    let swapHash: Hex | null = null
    let lastErr: Error | null = null

    if (intent.action === 'buy') {
      const approveHash = await walletClient.writeContract({
        address: usdc,
        abi: erc20Abi,
        functionName: 'approve',
        args: [router, amountIn],
        chain,
        account,
      })
      await publicClient.waitForTransactionReceipt({ hash: approveHash })
      ctx.onStep?.('approve', approveHash)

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
          await publicClient.waitForTransactionReceipt({ hash: swapHash })
          lastErr = null
          break
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err))
        }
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
      const raw = lastErr?.message ?? 'Uniswap swap failed on all fee tiers'
      // The USDC was already pulled from the user: send it back, so a failed
      // swap never leaves their money sitting in the server wallet.
      let refunded = intent.action !== 'buy'
      if (intent.action === 'buy') {
        try {
          const refund = await walletClient.writeContract({
            address: usdc,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [user, amountIn],
            chain,
            account,
          })
          await publicClient.waitForTransactionReceipt({ hash: refund })
          ctx.onStep?.('refund', refund)
          refunded = true
        } catch (err) {
          console.error(JSON.stringify({ level: 'error', code: 'SWAP_REVERTED', intentKey: intent.key, userId: user, refund: 'failed', raw: err instanceof Error ? err.message : String(err) }))
        }
      }
      throw new TradeError('SWAP_REVERTED', raw, { refunded })
    }
    ctx.onStep?.('swap', swapHash)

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
