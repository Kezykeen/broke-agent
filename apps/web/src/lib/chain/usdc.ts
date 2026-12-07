import { erc20Abi } from 'viem'

/** Canonical Base / Base Sepolia USDC (overridable via wallet config API). */
export const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
export const USDC_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as const

export const usdcAbi = erc20Abi

export function usdcForChain(chainId: number): `0x${string}` {
  return chainId === 8453 ? USDC_BASE : USDC_BASE_SEPOLIA
}
