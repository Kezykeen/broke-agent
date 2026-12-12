// Pre-trade checks (usability plan, "Errors part 1" and "Gas option A").
// Run before any transaction is sent. A failed check throws a TradeError with
// its code, so nothing is spent and the user sees why.
import { TradeError } from '@broke-agent/contracts'
import { createPublicClient, erc20Abi, formatEther, http, type PublicClient } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import {
  executionChain,
  executionRpcUrl,
  executionUsdc,
  spenderAddress,
  spenderPrivateKey,
} from './chainEnv.ts'

/**
 * Gas one trade can use: claim the permission, pull USDC, approve the router,
 * swap (up to three fee tiers tried, but only one lands). Generous on purpose.
 */
export const GAS_UNITS_PER_TRADE = 700_000n

/** Head-room on top of today's gas price, since it moves between check and send. */
const GAS_MARGIN_PCT = 150n

/** Admin alert fires when the wallet can pay for fewer trades than this. */
export const GAS_ALERT_TRADES = 10

export type SpenderGasStatus = {
  address: `0x${string}` | null
  balanceWei: string
  balanceEth: string
  needPerTradeWei: string
  tradesLeft: number
  /** Below one trade: trading pauses with GAS_LOW. */
  empty: boolean
  /** Below GAS_ALERT_TRADES trades: admin warning. */
  low: boolean
  error?: string
}

function client(): PublicClient {
  return createPublicClient({
    chain: executionChain(),
    transport: http(executionRpcUrl()),
  }) as PublicClient
}

/** The server wallet that pays gas today: from the private key, else the configured address. */
export function spenderWalletAddress(): `0x${string}` | null {
  const pk = spenderPrivateKey()
  if (pk) return privateKeyToAccount(pk).address
  return spenderAddress()
}

/** ETH the server wallet holds and how many trades that pays for. */
export async function readSpenderGas(pub: PublicClient = client()): Promise<SpenderGasStatus> {
  const address = spenderWalletAddress()
  if (!address) {
    return {
      address: null, balanceWei: '0', balanceEth: '0', needPerTradeWei: '0',
      tradesLeft: 0, empty: true, low: true, error: 'SPENDER_PRIVATE_KEY is not set',
    }
  }
  try {
    const [balance, gasPrice] = await Promise.all([
      pub.getBalance({ address }),
      pub.getGasPrice(),
    ])
    const need = (gasPrice * GAS_UNITS_PER_TRADE * GAS_MARGIN_PCT) / 100n
    const tradesLeft = need > 0n ? Number(balance / need) : 0
    return {
      address,
      balanceWei: balance.toString(),
      balanceEth: formatEther(balance),
      needPerTradeWei: need.toString(),
      tradesLeft,
      empty: balance < need,
      low: tradesLeft < GAS_ALERT_TRADES,
    }
  } catch (err) {
    return {
      address, balanceWei: '0', balanceEth: '0', needPerTradeWei: '0',
      tradesLeft: 0, empty: false, low: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/** Throws GAS_LOW when the server wallet can't pay for one more trade. */
export async function assertGas(pub: PublicClient = client()): Promise<void> {
  const gas = await readSpenderGas(pub)
  // An RPC hiccup reading the balance shouldn't block trading; the send itself
  // would then fail and be classified.
  if (gas.error && gas.address) return
  if (gas.empty) {
    console.warn(JSON.stringify({ level: 'warn', code: 'GAS_LOW', spender: gas.address, balanceEth: gas.balanceEth, needPerTradeWei: gas.needPerTradeWei }))
    throw new TradeError('GAS_LOW', `server wallet ${gas.address} has ${gas.balanceEth} ETH, needs ${formatEther(BigInt(gas.needPerTradeWei))}`)
  }
}

/** Throws USDC_LOW when the user's wallet can't cover a buy. */
export async function assertUsdc(
  user: `0x${string}`,
  amount: bigint,
  pub: PublicClient = client(),
): Promise<void> {
  const balance = await pub.readContract({
    address: executionUsdc(),
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [user],
  })
  if (balance < amount) {
    throw new TradeError('USDC_LOW', `wallet ${user} has ${balance} micro-USDC, needs ${amount}`, {
      needMicro: amount.toString(),
      haveMicro: balance.toString(),
    })
  }
}

/** Throws SPEND_LIMIT_EXPIRED or SPEND_LIMIT_USED from the permission's on-chain status. */
export async function assertSpendPermission(permission: unknown, amount: bigint): Promise<void> {
  const { getPermissionStatus } = await import('@base-org/account/spend-permission')
  const status = await getPermissionStatus(
    permission as Parameters<typeof getPermissionStatus>[0],
    { rpcUrl: executionRpcUrl() },
  )
  if (status.isRevoked || status.isExpired || !status.isActive) {
    throw new TradeError(
      'SPEND_LIMIT_EXPIRED',
      `spend permission not active (revoked=${status.isRevoked} expired=${status.isExpired})`,
    )
  }
  if (status.remainingSpend < amount) {
    throw new TradeError('SPEND_LIMIT_USED', `permission has ${status.remainingSpend} left, needs ${amount}`, {
      needMicro: amount.toString(),
      haveMicro: status.remainingSpend.toString(),
    })
  }
}
