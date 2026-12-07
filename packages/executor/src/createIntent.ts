import type { MicroUsdc, OrderIntent, StockScore } from '@broke-agent/contracts'

function stableKey(parts: Record<string, string>): string {
  const body = Object.keys(parts)
    .sort()
    .map((k) => `${k}:${parts[k]}`)
    .join('|')
  // Lightweight deterministic hash for demo uniqueness (not cryptographic)
  let h = 2166136261
  for (let i = 0; i < body.length; i++) {
    h ^= body.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `intent_${(h >>> 0).toString(16)}`
}

export type CreateIntentInput = {
  bucketId: string
  companyId: string
  action: 'buy' | 'sell' | 'hold'
  route: 'suggest' | 'execute'
  score: StockScore
  usdcAmount?: MicroUsdc
  tokenAmount?: bigint
  engineVersion?: string
  reason: string
}

export function createOrderIntent(input: CreateIntentInput): OrderIntent {
  const key = stableKey({
    bucketId: input.bucketId,
    companyId: input.companyId,
    action: input.action,
    scoreId: input.score.id,
    route: input.route,
    amount: (input.usdcAmount ?? 0n).toString(),
  })

  return {
    key,
    bucketId: input.bucketId,
    companyId: input.companyId,
    action: input.action,
    usdcAmount: input.usdcAmount,
    tokenAmount: input.tokenAmount,
    route: input.route,
    stockScoreId: input.score.id,
    inputs: JSON.stringify({
      S: input.score.S,
      E: input.score.E,
      D: input.score.D,
      R: input.score.R,
      F: input.score.F,
      gate: input.score.gate,
    }),
    trace: [`created: ${input.reason}`],
    state: 'created',
    engineVersion: input.engineVersion ?? 'broke-executor/0.1.0',
  }
}
