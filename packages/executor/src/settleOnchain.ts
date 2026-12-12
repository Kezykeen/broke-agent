import { TradeError, type OrderIntent } from '@broke-agent/contracts'
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  http,
  type Account,
  type Hex,
  type PublicClient,
  type WalletClient,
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
export const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

type Log = { address: string; topics: readonly (string | undefined)[]; data: string }

/** Raw token units that `to` received from `token` in these logs. */
export function receivedRaw(logs: readonly Log[], token: string, to: string): bigint {
  const topic = `0x${to.slice(2).toLowerCase().padStart(64, '0')}`
  let raw = 0n
  for (const l of logs) {
    if (l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER_TOPIC && l.topics[2]?.toLowerCase() === topic) {
      raw += BigInt(l.data)
    }
  }
  return raw
}

/** Raw token units (any decimals) to the app's 6-decimal micro-shares. */
export function toMicroShares(raw: bigint, decimals: number): bigint {
  return decimals >= 6 ? raw / 10n ** BigInt(decimals - 6) : raw * 10n ** BigInt(6 - decimals)
}

export type SettleStep = 'spend' | 'approve' | 'swap_sent' | 'swap' | 'refund'

export type SettleContext = {
  userId: string
  spendPermission: unknown | null
  /**
   * Called after each transaction: 'swap_sent' as soon as the swap is broadcast,
   * the others once they land. The trade keeps the trail of hashes.
   */
  onStep?: (step: SettleStep, txHash: string) => void
}

export type SettleClients = {
  publicClient: PublicClient
  walletClient: WalletClient
  account: Account
}

export type OnchainSettlementDeps = {
  resolveToken: (companyId: string) => Promise<{
    address: `0x${string}`
    decimals: number
  } | null>
  /** Throws PRICE_STALE when the newest price for the stock is too old. */
  checkPrice?: (companyId: string) => Promise<void>
  /** Chain clients for the server wallet. Default: viem over RPC_URL. Tests pass fakes. */
  clients?: (pk: `0x${string}`) => SettleClients
  /** Base wait between retries of a send the RPC rejected, in ms. Default 2000. */
  retryDelayMs?: number
}

function receiptTimeoutMs(): number {
  const n = Number(process.env.SETTLE_RECEIPT_TIMEOUT_MS ?? '25000')
  return Number.isFinite(n) && n > 0 ? n : 25_000
}

function defaultClients(pk: `0x${string}`): SettleClients {
  // Count nonces locally: the load-balanced RPC can hand back a stale nonce
  // between our own back-to-back transactions.
  const account = privateKeyToAccount(pk, { nonceManager })
  const chain = executionChain()
  const transport = http(executionRpcUrl())
  return {
    account,
    publicClient: createPublicClient({ chain, transport }) as PublicClient,
    walletClient: createWalletClient({ account, chain, transport }),
  }
}

const firstLine = (err: unknown) => String(err instanceof Error ? err.message : err).split('\n')[0]

/**
 * Buys a tokenized stock with the user's USDC:
 * 1. Pull USDC via the Base Account spend permission (`prepareSpendCallData`)
 * 2. Approve and swap on Uniswap V3 SwapRouter02, stock straight to the user
 * Or, when the spend limit names the SpendSwapper contract, both in ONE transaction.
 *
 * Fails closed without SPENDER_PRIVATE_KEY, router, token row or spend permission.
 * Sells are refused: the permission only lets the agent spend USDC, so the
 * server can never move stock out of the user's wallet.
 *
 * Money safety:
 * - every check and the quote run before any money moves;
 * - once USDC is pulled, a swap that definitely failed is refunded;
 * - a swap that was broadcast but never confirmed is NOT refunded (it may still
 *   land): it fails with SETTLE_PENDING for an admin to check.
 */
export function createOnchainSettlement(
  deps: OnchainSettlementDeps,
): (
  intent: OrderIntent,
  ctx: SettleContext,
) => Promise<{ txHash: string; userOpHash: string; amountOut?: bigint }> {
  const retryDelay = deps.retryDelayMs ?? 2000
  return async (intent, ctx) => {
    if (intent.action === 'sell') {
      throw new TradeError('SELL_IN_WALLET', `sell of ${intent.companyId} refused: the spend permission only covers USDC`)
    }
    if (intent.action !== 'buy') {
      throw new Error(`${intent.action} intents cannot settle`)
    }
    const pk = spenderPrivateKey()
    if (!pk) {
      throw new Error('SPENDER_PRIVATE_KEY is not set — cannot settle trades on-chain')
    }
    const router = swapRouterAddress()
    if (!router) {
      throw new Error('SWAP_ROUTER_ADDRESS is not set — required on Base Sepolia (optional override on mainnet)')
    }
    const amountIn = intent.usdcAmount ?? 0n
    if (amountIn <= 0n) throw new Error('buy intent missing usdcAmount')

    const token = await deps.resolveToken(intent.companyId)
    if (!token) {
      throw new Error(`No tokenized stock address for ${intent.companyId} — run universe.build`)
    }
    if (!ctx.userId || !/^0x[a-fA-F0-9]{40}$/i.test(ctx.userId)) {
      throw new Error('user wallet required for settlement')
    }
    if (!ctx.spendPermission) {
      throw new TradeError('SPEND_LIMIT_EXPIRED', 'No spend permission on the book — renew spend in Wallet before trading')
    }

    const { publicClient, walletClient, account } = (deps.clients ?? defaultClients)(pk)
    const chain = walletClient.chain ?? executionChain()
    const usdc = executionUsdc()
    const user = ctx.userId.toLowerCase() as `0x${string}`
    const timeout = receiptTimeoutMs()

    // Pre-trade checks: a failed one is a named error and nothing is sent.
    await deps.checkPrice?.(intent.companyId)
    await assertSpendPermission(ctx.spendPermission, amountIn)
    await assertUsdc(user, amountIn, publicClient)
    await assertGas(publicClient)

    // A router address from the wrong network (e.g. the Sepolia one on mainnet)
    // has no code: calls to it "succeed" and do nothing. Refuse before any money moves.
    const routerCode = await publicClient.getCode({ address: router })
    if (!routerCode || routerCode === '0x') {
      throw new TradeError('SETTLE_UNAVAILABLE', `swap router ${router} has no contract on ${chain.name}; check SWAP_ROUTER_ADDRESS`)
    }

    // Pick the pool and the least output we accept BEFORE any money moves; a pair
    // with no pool fails here with nothing spent.
    const quote = await quoteBuy(publicClient, usdc, token.address, amountIn, swapFeeTier())

    const delivered = (logs: readonly Log[]) => {
      const raw = receivedRaw(logs, token.address, user)
      return raw > 0n ? toMicroShares(raw, token.decimals) : undefined
    }

    // Spend limits that name the SpendSwapper contract buy in ONE transaction:
    // pull + swap together, so a failure can never strand the user's USDC.
    const swapper = spendSwapperAddress()
    if (swapper && usesSpendSwapper(ctx.spendPermission)) {
      const hash = await buyThroughSwapper({
        pub: publicClient,
        wallet: walletClient,
        account,
        swapper,
        spendPermission: ctx.spendPermission,
        tokenOut: token.address,
        amountIn,
        fee: quote.fee,
        minOut: quote.minOut,
        intentKey: intent.key,
        timeoutMs: timeout,
        onSent: (h) => ctx.onStep?.('swap_sent', h),
      })
      ctx.onStep?.('swap', hash)
      let amountOut: bigint | undefined
      try {
        amountOut = delivered((await publicClient.getTransactionReceipt({ hash })).logs)
      } catch { /* the trade still landed; the amount is filled in later */ }
      return { txHash: hash, userOpHash: `swapper_${intent.key}`, amountOut }
    }

    /**
     * Send, retrying only when the RPC rejected the gas estimate: the public Base
     * RPC is load-balanced, so the estimate can hit a node that hasn't seen our
     * previous transaction yet and "revert". Nothing was broadcast in that case.
     */
    const send = async (req: { to: `0x${string}`; data: Hex; value?: bigint }): Promise<Hex> => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await walletClient.sendTransaction({ ...req, value: req.value ?? 0n, chain, account })
        } catch (err) {
          if (attempt >= 4 || !/execution reverted/i.test(String(err))) throw err
          await new Promise((r) => setTimeout(r, retryDelay * attempt))
        }
      }
    }
    /** Wait for a transaction and require that it succeeded. */
    const landed = async (hash: Hex, what: string) => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout })
      if (receipt.status !== 'success') throw new Error(`${what} reverted on-chain (${hash})`)
      return receipt
    }

    // 1. Pull the USDC into the server wallet. A failure here leaves the user's
    //    USDC where it was (the spend itself either landed or it didn't).
    const { prepareSpendCallData } = await import('@base-org/account/spend-permission')
    const spendCalls = await prepareSpendCallData(
      ctx.spendPermission as Parameters<typeof prepareSpendCallData>[0],
      amountIn,
      // No recipient: the spend already lands in this wallet. Passing one made
      // the library add a pointless self-transfer.
      undefined,
      { rpcUrl: executionRpcUrl() },
    )
    for (const call of spendCalls) {
      const hash = await send({ to: call.to, data: call.data, value: call.value ?? 0n })
      await landed(hash, 'spend')
      ctx.onStep?.('spend', hash)
    }

    // 2. Approve + swap. From here the USDC sits in the server wallet: any
    //    definite failure is refunded.
    let swapHash: Hex | null = null
    let cause: unknown
    let sendingSwap = false
    try {
      const approveHash = await walletClient.writeContract({
        address: usdc, abi: erc20Abi, functionName: 'approve', args: [router, amountIn], chain, account,
      })
      await landed(approveHash, 'approve')
      ctx.onStep?.('approve', approveHash)

      sendingSwap = true
      swapHash = await send({
        to: router,
        data: encodeFunctionData({
          abi: swapRouterAbi,
          functionName: 'exactInputSingle',
          args: [{
            tokenIn: usdc, tokenOut: token.address, fee: quote.fee, recipient: user,
            amountIn, amountOutMinimum: quote.minOut, sqrtPriceLimitX96: 0n,
          }],
        }),
      })
      ctx.onStep?.('swap_sent', swapHash)
    } catch (err) {
      // A rejected gas estimate means nothing was broadcast. Any other error while
      // sending the swap (timeout, dropped connection) may have broadcast it.
      if (sendingSwap && !/execution reverted/i.test(String(err))) {
        throw new TradeError('SETTLE_PENDING', `sending the swap failed and it may have been broadcast: ${firstLine(err)}. USDC not refunded; check the server wallet.`)
      }
      cause = err
    }

    if (swapHash) {
      let receipt: Awaited<ReturnType<typeof publicClient.waitForTransactionReceipt>> | null = null
      try {
        receipt = await publicClient.waitForTransactionReceipt({ hash: swapHash, timeout })
      } catch (err) {
        // Broadcast but unconfirmed: it may still land, so refunding now could pay twice.
        throw new TradeError('SETTLE_PENDING', `swap ${swapHash} was sent but no receipt came back: ${firstLine(err)}. USDC not refunded; check the transaction.`)
      }
      if (receipt.status === 'success') {
        const amountOut = delivered(receipt.logs)
        if (amountOut) {
          ctx.onStep?.('swap', swapHash)
          return { txHash: swapHash, userOpHash: `spend_${intent.key}`, amountOut }
        }
        cause = new Error(`swap ${swapHash} succeeded but sent no ${intent.companyId} to the user`)
      } else {
        cause = new Error(`swap reverted on-chain (${swapHash})`)
      }
    }

    // 3. The swap definitely did not deliver: send the USDC straight back.
    let refunded = false
    try {
      const refundHash = await walletClient.writeContract({
        address: usdc, abi: erc20Abi, functionName: 'transfer', args: [user, amountIn], chain, account,
      })
      await landed(refundHash, 'refund')
      ctx.onStep?.('refund', refundHash)
      refunded = true
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', code: 'SWAP_REVERTED', intentKey: intent.key, userId: user, refund: 'failed', raw: firstLine(err) }))
    }
    throw new TradeError(
      'SWAP_REVERTED',
      `swap failed after the USDC was pulled; ${refunded ? 'refunded to the user' : 'REFUND FAILED, admin must return it'}. Cause: ${firstLine(cause)}`,
      { refunded },
    )
  }
}

export function bindSettlement(
  settle: ReturnType<typeof createOnchainSettlement>,
  ctx: SettleContext,
): SettlementAdapter {
  return (intent) => settle(intent, ctx)
}
