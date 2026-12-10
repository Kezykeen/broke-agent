import { base, baseSepolia } from 'viem/chains'

const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
const USDC_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as const

/** Uniswap SwapRouter02 on Base mainnet. Override with SWAP_ROUTER_ADDRESS. */
const SWAP_ROUTER_BASE = '0x2626664c2603336E57B271c5C0b26F421741e481' as const

function env(name: string): string | undefined {
  const v = process.env[name]
  return v && v.trim() ? v.trim() : undefined
}

function isAddress(value: string | undefined): value is `0x${string}` {
  return Boolean(value && /^0x[a-fA-F0-9]{40}$/.test(value))
}

export function executionNetwork(): 'base-sepolia' | 'base' {
  const raw = (env('APP_NETWORK') ?? env('VITE_APP_NETWORK') ?? 'base').toLowerCase()
  return raw === 'base-sepolia' || raw === 'sepolia' ? 'base-sepolia' : 'base'
}

export function executionChain() {
  return executionNetwork() === 'base' ? base : baseSepolia
}

export function executionRpcUrl(): string {
  const override = env('RPC_URL') ?? env('VITE_RPC_URL')
  if (override) return override
  return executionNetwork() === 'base'
    ? 'https://mainnet.base.org'
    : 'https://sepolia.base.org'
}

export function executionUsdc(): `0x${string}` {
  const override = env('USDC_ADDRESS') ?? env('VITE_USDC_ADDRESS')
  if (isAddress(override)) return override
  return executionNetwork() === 'base' ? USDC_BASE : USDC_BASE_SEPOLIA
}

export function spenderAddress(): `0x${string}` | null {
  const raw = env('SPENDER_ADDRESS') ?? env('VITE_SPENDER_ADDRESS')
  return isAddress(raw) ? raw : null
}

export function spenderPrivateKey(): `0x${string}` | null {
  const raw = env('SPENDER_PRIVATE_KEY')
  return raw && /^0x[a-fA-F0-9]{64}$/.test(raw) ? (raw as `0x${string}`) : null
}

export function floatFunderPrivateKey(): `0x${string}` | null {
  const raw = env('FLOAT_FUNDER_PRIVATE_KEY')
  return raw && /^0x[a-fA-F0-9]{64}$/.test(raw) ? (raw as `0x${string}`) : null
}

export function swapRouterAddress(): `0x${string}` | null {
  const raw = env('SWAP_ROUTER_ADDRESS')
  if (isAddress(raw)) return raw
  // Sepolia often has no liquid tokenized-stock pools — require explicit router there.
  if (executionNetwork() === 'base') return SWAP_ROUTER_BASE
  return null
}

export function swapFeeTier(): number[] {
  const raw = env('SWAP_FEE_TIERS') ?? env('DEX_FEE_TIERS') ?? '500,3000,10000'
  return raw.split(',').map(Number).filter((n) => Number.isFinite(n) && n > 0)
}

export function floatTargetMicro(): bigint {
  const usdc = Number(env('FLOAT_TARGET_USDC') ?? '50')
  if (!Number.isFinite(usdc) || usdc <= 0) return 50_000_000n
  return BigInt(Math.round(usdc * 1_000_000))
}
