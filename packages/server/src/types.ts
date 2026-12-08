export type ApiResult = {
  status: number
  body: unknown
}

export type WalletConfigResponse = {
  ok: true
  network: 'base-sepolia' | 'base'
  chainId: number
  usdc: `0x${string}`
  spender: `0x${string}` | null
  spenderConfigured: boolean
  treasury: `0x${string}` | null
  treasuryConfigured: boolean
  paymasterUrl: string | null
  asOf: string
}

export type X402StatusResponse = {
  ok: true
  facilitator: 'cdp' | 'unavailable'
  network: 'base-sepolia' | 'base'
  environment: 'development' | 'production'
  configured: boolean
  message: string
  asOf: string
}

export type X402PayKind = 'quote' | 'filing' | 'metrics' | 'cast'

export type X402PayRequest = {
  kind: X402PayKind
  symbol?: string
  payer: string
  runId: string
  purpose: 'listening' | 'research'
  maxPriceMicro: string
  /** Client budget remaining (micro-USDC) — server refuses if price exceeds it */
  budgetRemainingMicro: string
}

export type X402PayResponse = {
  ok: true
  kind: X402PayKind
  priceMicro: string
  settlement: 'cdp' | 'offchain-budget'
  receipt: {
    id: string
    runId: string
    payer: string
    url: string
    amount: string
    txHash: string
    purpose: 'listening' | 'research'
  }
  payload: unknown
  asOf: string
}
