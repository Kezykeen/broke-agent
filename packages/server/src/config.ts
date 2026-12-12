const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const
const USDC_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as const

function env(name: string): string | undefined {
  const v = process.env[name]
  return v && v.trim() ? v.trim() : undefined
}

function isAddress(value: string | undefined): value is `0x${string}` {
  return Boolean(value && /^0x[a-fA-F0-9]{40}$/.test(value))
}

export function appNetwork(): 'base-sepolia' | 'base' {
  // Default Base mainnet — Base Account spend permissions refuse Sepolia for many wallets.
  const raw = (env('APP_NETWORK') ?? env('VITE_APP_NETWORK') ?? 'base').toLowerCase()
  return raw === 'base-sepolia' || raw === 'sepolia' ? 'base-sepolia' : 'base'
}

export function appChainId(): number {
  return appNetwork() === 'base' ? 8453 : 84532
}

export function usdcAddress(): `0x${string}` {
  const override = env('USDC_ADDRESS') ?? env('VITE_USDC_ADDRESS')
  if (isAddress(override)) return override
  return appNetwork() === 'base' ? USDC_BASE : USDC_BASE_SEPOLIA
}

/**
 * The spender new spend limits name. With the SpendSwapper contract deployed
 * (SPEND_SWAPPER_ADDRESS) that is the contract, so a buy is one all-or-nothing
 * transaction; otherwise the server wallet (SPENDER_ADDRESS), as before.
 */
export function spenderAddress(): `0x${string}` | null {
  const swapper = env('SPEND_SWAPPER_ADDRESS') ?? env('VITE_SPEND_SWAPPER_ADDRESS')
  if (isAddress(swapper)) return swapper
  const raw = env('SPENDER_ADDRESS') ?? env('VITE_SPENDER_ADDRESS')
  return isAddress(raw) ? raw : null
}

export function paymasterUrl(): string | null {
  return env('PAYMASTER_URL') ?? env('VITE_PAYMASTER_URL') ?? null
}

export function rpcUrl(): string {
  const override = env('RPC_URL') ?? env('VITE_RPC_URL')
  if (override) return override
  return appNetwork() === 'base'
    ? 'https://mainnet.base.org'
    : 'https://sepolia.base.org'
}

export function cdpConfigured(): boolean {
  return Boolean(env('CDP_API_KEY_ID') && env('CDP_API_KEY_SECRET'))
}

export function x402AllowBudgetSettlement(): boolean {
  // Production (Vercel): fail closed unless explicitly enabled.
  // Local dev: allow labeled offchain-budget so paidFetch works without CDP.
  const fallback = process.env.VERCEL ? 'false' : 'true'
  const raw = (env('X402_ALLOW_BUDGET_SETTLEMENT') ?? fallback).toLowerCase()
  return raw !== '0' && raw !== 'false' && raw !== 'no'
}
