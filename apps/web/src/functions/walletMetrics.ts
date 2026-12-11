import type { Bucket, Trade, X402Receipt } from '@broke-agent/contracts'
import type { BudgetSnapshot } from '@broke-agent/x402'
import { openPlans } from './bookPlans'

export type WalletMoneyMetrics = {
  /** Live chain USDC when known. */
  usdcInWallet: bigint | null
  /** Sum of open-plan book marks (NAV). */
  bookNav: bigint
  /** USDC spent on buys across all trades. */
  totalDeployed: bigint
  /** USDC received from sells across all trades. */
  totalReturned: bigint
  /** returned − deployed (can be negative). */
  netTradingFlow: bigint
  /** Buy trade count. */
  buyCount: number
  /** Sell trade count. */
  sellCount: number
  /** Confirmed trade count. */
  tradeCount: number
  /** Sum of x402 research/listening receipts. */
  dataSpend: bigint
  /** Data budget remaining. */
  dataBudgetLeft: bigint
  /** Data budget total. */
  dataBudgetTotal: bigint
  /** Open (non-closed) plans. */
  openPlanCount: number
  /** Plans with live on-book active status. */
  livePlanCount: number
  /** Sum of period caps on open plans. */
  openCaps: bigint
  /** Active plan spend left (chain allowance when known). */
  spendLeft: bigint
  /** Active plan period cap. */
  periodCap: bigint
  spendAuthorized: boolean
}

function isBuy(trade: Trade): boolean {
  return trade.userAction !== 'sell'
}

export function computeWalletMetrics(input: {
  buckets: readonly Bucket[]
  trades: readonly Trade[]
  receipts: readonly X402Receipt[]
  budget: BudgetSnapshot
  chainUsdc: bigint | null
  spendLeft: bigint
  periodCap: bigint
  spendAuthorized: boolean
}): WalletMoneyMetrics {
  const open = openPlans(input.buckets)
  let bookNav = 0n
  let openCaps = 0n
  let livePlanCount = 0
  for (const b of open) {
    bookNav += b.usdcTotal
    openCaps += b.permission.usdcCap
    if (b.status === 'active') livePlanCount += 1
  }

  let totalDeployed = 0n
  let totalReturned = 0n
  let buyCount = 0
  let sellCount = 0
  for (const t of input.trades) {
    if (isBuy(t)) {
      totalDeployed += t.amountIn
      buyCount += 1
    } else {
      totalReturned += t.amountIn
      sellCount += 1
    }
  }

  let dataSpend = 0n
  for (const r of input.receipts) {
    dataSpend += r.amount
  }

  return {
    usdcInWallet: input.chainUsdc,
    bookNav,
    totalDeployed,
    totalReturned,
    netTradingFlow: totalReturned - totalDeployed,
    buyCount,
    sellCount,
    tradeCount: input.trades.length,
    dataSpend,
    dataBudgetLeft: input.budget.remaining,
    dataBudgetTotal: input.budget.total,
    openPlanCount: open.length,
    livePlanCount,
    openCaps,
    spendLeft: input.spendLeft,
    periodCap: input.periodCap,
    spendAuthorized: input.spendAuthorized,
  }
}
