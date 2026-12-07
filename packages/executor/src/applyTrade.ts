import type { Bucket, Trade } from '@broke-agent/contracts'

/**
 * Apply a settled trade to bucket allocations.
 * Fair-fill demo: NAV (usdcTotal) unchanged; cash ↔ tokenHeld move inside the line.
 */
export function applyTradeToBucket(bucket: Bucket, trade: Trade): Bucket {
  const isSell = trade.userAction === 'sell'

  const allocations = bucket.allocations.map((row) => {
    if (row.companyId !== trade.companyId) return row

    if (isSell) {
      const tokens =
        row.tokenHeld >= trade.amountOut ? row.tokenHeld - trade.amountOut : 0n
      return {
        ...row,
        cashLeft: row.cashLeft + trade.amountIn,
        tokenHeld: tokens,
      }
    }

    const cash =
      row.cashLeft >= trade.amountIn ? row.cashLeft - trade.amountIn : 0n
    return {
      ...row,
      cashLeft: cash,
      tokenHeld: row.tokenHeld + trade.amountOut,
    }
  })

  return { ...bucket, allocations }
}

/** Sum of USDC notional spent against the bucket permission cap. */
export function spentAgainstCap(
  trades: readonly Trade[],
  bucketId: string,
): bigint {
  return trades.reduce(
    (sum, t) => (t.bucketId === bucketId ? sum + t.amountIn : sum),
    0n,
  )
}
