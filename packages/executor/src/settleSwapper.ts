// Buys through the SpendSwapper contract (contracts/SpendSwapper.sol): one transaction
// claims the permission if needed, pulls the user's USDC, swaps it and sends the stock
// token to the user. If any step fails the transaction reverts and no USDC moves.
import { TradeError } from '@broke-agent/contracts'
import {
  isAddress,
  keccak256,
  toHex,
  type Account,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem'
import { spendSwapperAbi } from './spendSwapperArtifact.ts'

/** Uniswap QuoterV2 on Base mainnet. Override with SWAP_QUOTER_ADDRESS. */
const QUOTER_BASE = '0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a' as const

const quoterAbi = [
  {
    type: 'function',
    name: 'quoteExactInputSingle',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'fee', type: 'uint24' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' },
        ],
      },
    ],
    outputs: [
      { name: 'amountOut', type: 'uint256' },
      { name: 'sqrtPriceX96After', type: 'uint160' },
      { name: 'initializedTicksCrossed', type: 'uint32' },
      { name: 'gasEstimate', type: 'uint256' },
    ],
  },
] as const

function env(name: string): string | undefined {
  const v = process.env[name]
  return v && v.trim() ? v.trim() : undefined
}

/** The deployed SpendSwapper. Unset = trades use the server wallet as spender, as before. */
export function spendSwapperAddress(): `0x${string}` | null {
  const raw = env('SPEND_SWAPPER_ADDRESS') ?? env('VITE_SPEND_SWAPPER_ADDRESS')
  return isAddress(raw ?? '') ? (raw as `0x${string}`) : null
}

function quoterAddress(): `0x${string}` {
  const raw = env('SWAP_QUOTER_ADDRESS')
  return raw && isAddress(raw) ? raw : QUOTER_BASE
}

/** Most a swap may lose to price movement, in basis points (default 2%). */
export function slippageBps(): bigint {
  const n = Number(env('SWAP_SLIPPAGE_BPS') ?? '200')
  return BigInt(Number.isFinite(n) && n >= 0 && n <= 5000 ? Math.round(n) : 200)
}

type StoredPermission = {
  signature: string
  permission: {
    account: string
    spender: string
    token: string
    allowance: string | number | bigint
    period: number
    start: number
    end: number
    salt: string | number | bigint
    extraData?: string
  }
}

function stored(value: unknown): StoredPermission | null {
  const v = value as StoredPermission | null
  return v?.permission?.spender && typeof v.signature === 'string' ? v : null
}

/** True when the user's spend limit names the SpendSwapper, so buys go through it. */
export function usesSpendSwapper(spendPermission: unknown): boolean {
  const swapper = spendSwapperAddress()
  const p = stored(spendPermission)
  return Boolean(swapper && p && p.permission.spender.toLowerCase() === swapper.toLowerCase())
}

/** Best pool for the pair and the least output we accept from it. */
export async function quoteBuy(
  pub: PublicClient,
  tokenIn: `0x${string}`,
  tokenOut: `0x${string}`,
  amountIn: bigint,
  fees: number[],
): Promise<{ fee: number; amountOut: bigint; minOut: bigint }> {
  let best: { fee: number; amountOut: bigint } | null = null
  for (const fee of fees) {
    try {
      const { result } = await pub.simulateContract({
        address: quoterAddress(),
        abi: quoterAbi,
        functionName: 'quoteExactInputSingle',
        args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }],
      })
      const amountOut = result[0]
      if (amountOut > 0n && (!best || amountOut > best.amountOut)) best = { fee, amountOut }
    } catch {
      // No pool at this fee tier.
    }
  }
  if (!best) {
    throw new TradeError('SWAP_REVERTED', `no Uniswap pool quotes ${tokenOut} for USDC on fee tiers ${fees.join(',')}`)
  }
  const minOut = (best.amountOut * (10_000n - slippageBps())) / 10_000n
  return { ...best, minOut }
}

/** One transaction: claim (if needed) + pull + swap to the user. Returns the tx hash. */
export async function buyThroughSwapper(opts: {
  pub: PublicClient
  wallet: WalletClient
  account: Account
  swapper: `0x${string}`
  spendPermission: unknown
  tokenOut: `0x${string}`
  amountIn: bigint
  fee: number
  minOut: bigint
  intentKey: string
  /** Most to wait for the receipt, in ms. */
  timeoutMs?: number
  /** Called as soon as the transaction is broadcast. */
  onSent?: (hash: Hex) => void
}): Promise<Hex> {
  const p = stored(opts.spendPermission)
  if (!p) throw new TradeError('SPEND_LIMIT_EXPIRED', 'spend permission on the book has no signature')
  const perm = p.permission
  const args = [
    {
      account: perm.account as `0x${string}`,
      spender: perm.spender as `0x${string}`,
      token: perm.token as `0x${string}`,
      allowance: BigInt(perm.allowance),
      period: Number(perm.period),
      start: Number(perm.start),
      end: Number(perm.end),
      salt: BigInt(perm.salt),
      extraData: (perm.extraData ?? '0x') as Hex,
    },
    p.signature as Hex,
    opts.amountIn,
    opts.tokenOut,
    opts.fee,
    opts.minOut,
    keccak256(toHex(opts.intentKey)),
  ] as const

  // Simulate first: a revert here costs nothing and names the reason.
  try {
    await opts.pub.simulateContract({
      address: opts.swapper,
      abi: spendSwapperAbi,
      functionName: 'buy',
      args,
      account: opts.account,
    })
  } catch (err) {
    throw new TradeError('SWAP_REVERTED', `buy would revert, nothing sent: ${String((err as Error).message ?? err).split('\n')[0]}`)
  }

  const hash = await opts.wallet.writeContract({
    address: opts.swapper,
    abi: spendSwapperAbi,
    functionName: 'buy',
    args,
    account: opts.account,
    chain: opts.wallet.chain,
  })
  opts.onSent?.(hash)
  let receipt: Awaited<ReturnType<PublicClient['waitForTransactionReceipt']>>
  try {
    receipt = await opts.pub.waitForTransactionReceipt({ hash, timeout: opts.timeoutMs })
  } catch (err) {
    // Sent but unconfirmed: it may still land. Retrying now could buy twice.
    throw new TradeError('SETTLE_PENDING', `buy ${hash} was sent but no receipt came back: ${String((err as Error).message ?? err).split('\n')[0]}`)
  }
  if (receipt.status !== 'success') {
    throw new TradeError('SWAP_REVERTED', `buy reverted on-chain (${hash}); no USDC moved`)
  }
  return hash
}
