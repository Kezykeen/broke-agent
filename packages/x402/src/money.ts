import type { MicroUsdc } from '@broke-agent/contracts'

/** 1 USDC = 1_000_000 micro-USDC */
export const MICRO_USDC = 1_000_000n

export function usdcToMicro(usdc: number): MicroUsdc {
  return BigInt(Math.round(usdc * 1_000_000))
}

export function microToUsdc(micro: MicroUsdc): number {
  return Number(micro) / 1_000_000
}

export function formatUsdc(micro: MicroUsdc, digits = 2): string {
  return microToUsdc(micro).toFixed(digits)
}
