import type { MicroUsdc } from '@broke-agent/contracts'
import { MICRO_USDC } from './money.ts'

/** Live Yahoo marks only — no demo fallback spots. */
let liveSpots: Record<string, number> = {}

/** Inject live Yahoo marks used by fills + share sizing. */
export function setLiveSpots(spots: Record<string, number>): void {
  liveSpots = { ...spots }
}

export function getLiveSpots(): Record<string, number> {
  return { ...liveSpots }
}

export function spotUsdc(companyId: string): number {
  const px = liveSpots[companyId]
  if (px == null || !(px > 0)) {
    throw new Error(
      `no live mark for ${companyId} — wait for Yahoo bootstrap before sizing fills`,
    )
  }
  return px
}

/** Token amount in 6-decimal micro-shares for a USDC notional. */
export function sharesForUsdc(companyId: string, usdcAmount: MicroUsdc): bigint {
  const px = spotUsdc(companyId)
  const priceMicro = BigInt(Math.round(px * Number(MICRO_USDC)))
  if (priceMicro <= 0n) return 0n
  return (usdcAmount * MICRO_USDC) / priceMicro
}

export { MICRO_USDC }
