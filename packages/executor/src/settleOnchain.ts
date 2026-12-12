import { TradeError, type OrderIntent } from '@broke-agent/contracts'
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
import { assertGas, assertSpendPermission, assertUsdc } from './preflight.ts'
import {
  buyThroughSwapper,
  quoteBuy,
  spendSwapperAddress,
  usesSpendSwapper,
} from './settleSwapper.ts'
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

/** keccak256("Transfer(address,address,uint256)") */
const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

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

    // Pre-trade checks: a failed one is a named error and nothing is sent.
    await deps.checkPrice?.(intent.companyId)
    if (intent.action === 'buy') {
      await assertSpendPermission(ctx.spendPermission, amountIn)
      await assertUsdc(user, amountIn, publicClient as never)
    }
    await assertGas(publicClient as never)

    // A router address from the wrong network (e.g. the Sepolia one on mainnet)
    // has no code: calls to it "succeed" and do nothing. Refuse before any money moves.
    const routerCode = await publicClient.getCode({ address: router })
    if (!routerCode || routerCode === '0x') {
      throw new TradeError(
        'SETTLE_UNAVAILABLE',
        `swap router ${router} has no contract on ${chain.name}; check SWAP_ROUTER_ADDRESS`,
      )
    }

    // Spend limits that name the SpendSwapper contract buy in ONE transaction:
    // pull + swap together, so a failure can never strand the user's USDC.
    const swapper = spendSwapperAddress()
    if (intent.action === 'buy' && swapper && usesSpendSwapper(ctx.spendPermission)) {
      const quote = await quoteBuy(
        publicClient as never,
        usdc,
        token.address,
        amountIn,
        swapFeeTier(),
      )
      const hash = await buyThroughSwapper({
        pub: publicClient as never,
        wallet: walletClient as never,
        account,
        swapper,
        spendPermission: ctx.spendPermission,
        tokenOut: token.address,
        amountIn,
        fee: quote.fee,
        minOut: quote.minOut,
        intentKey: intent.key,
      })
      ctx.onStep?.('swap', hash)
      return { txHash: hash, userOpHash: `swapper_${intent.key}` }
    }

    // Pick the pool and the least output we accept BEFORE any money moves; a pair
    // with no pool fails here with nothing spent.
    const buyQuote =
      intent.action === 'buy'
        ? await quoteBuy(publicClient as never, usdc, token.address, amountIn, swapFeeTier())
        : null

    const spendCalls = await prepareSpendCallData(
      ctx.spendPermission as Parameters<typeof prepareSpendCallData>[0],
      spendAmount,
      // No recipient: the spend already lands in this wallet. Passing one made
      // the library add a pointless self-transfer.
      undefined,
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
      ctx.onStep?.('spend', lastTx)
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
      ctx.onStep?.('approve', approveHash)

      for (const fee of buyQuote ? [buyQuote.fee] : fees) {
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
                amountOutMinimum: buyQuote?.minOut ?? 0n,
                sqrtPriceLimitX96: 0n,
              },
            ],
          })
          // Same RPC lag as the spend: the gas estimate can reach a node that
          // hasn't seen the approval yet and "revert". Wait and retry.
          for (let attempt = 1; ; attempt++) {
            try {
              swapHash = await walletClient.sendTransaction({
                to: router,
                data,
                value: 0n,
                chain,
                account,
              })
              break
            } catch (err) {
              if (attempt >= 4 || !/execution reverted/i.test(String(err))) throw err
              await new Promise((r) => setTimeout(r, 2000 * attempt))
            }
          }
          const receipt = await publicClient.waitForTransactionReceipt({ hash: swapHash })
          if (receipt.status !== 'success') {
            swapHash = null
            throw new Error(`swap reverted on fee tier ${fee}`)
          }
          // A "successful" call that moved no stock to the user is still a failure.
          const delivered = receipt.logs.some(
            (l) =>
              l.address.toLowerCase() === token.address.toLowerCase() &&
              l.topics[0] === TRANSFER_TOPIC &&
              l.topics[2]?.toLowerCase() === `0x${user.slice(2).padStart(64, '0')}`,
          )
          if (!delivered) {
            swapHash = null
            throw new Error(`swap sent no ${intent.companyId} to the user (tx ${receipt.transactionHash})`)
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
