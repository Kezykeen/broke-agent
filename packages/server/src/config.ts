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
  const raw = (env('APP_NETWORK') ?? env('VITE_APP_NETWORK') ?? 'base-sepolia').toLowerCase()
  return raw === 'base' || raw === 'mainnet' ? 'base' : 'base-sepolia'
}

export function appChainId(): number {
  return appNetwork() === 'base' ? 8453 : 84532
}

export function usdcAddress(): `0x${string}` {
  const override = env('USDC_ADDRESS') ?? env('VITE_USDC_ADDRESS')
  if (isAddress(override)) return override
  return appNetwork() === 'base' ? USDC_BASE : USDC_BASE_SEPOLIA
}

export function spenderAddress(): `0x${string}` | null {
  const raw = env('SPENDER_ADDRESS') ?? env('VITE_SPENDER_ADDRESS')
  return isAddress(raw) ? raw : null
}

export function paymasterUrl(): string | null {
  return env('PAYMASTER_URL') ?? env('VITE_PAYMASTER_URL') ?? null
}

export function cdpConfigured(): boolean {
  return Boolean(
    env('CDP_API_KEY_ID') &&
      env('CDP_API_KEY_SECRET') &&
      (env('CDP_WALLET_SECRET') || env('CDP_API_KEY_SECRET')),
  )
}

export function x402AllowBudgetSettlement(): boolean {
  // Explicit opt-in for hackathon/prod demos without CDP — still labeled offchain-budget
  const raw = (env('X402_ALLOW_BUDGET_SETTLEMENT') ?? 'true').toLowerCase()
  return raw !== '0' && raw !== 'false' && raw !== 'no'
}
