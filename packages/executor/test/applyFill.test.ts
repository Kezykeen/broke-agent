// Saving a fill to the wallet book: the app reads `buckets`, so the holding must
// move there, on the intent's own plan, and recording twice must not double it.
import { describe, expect, it } from 'vitest'
import type { Bucket, OrderIntent, Trade } from '@broke-agent/contracts'
import { applyFillToBook } from '../src/applyTrade.ts'

const plan = (id: string, cash: bigint): Bucket => ({
  id, userId: '0xu', name: id, usdcTotal: cash, risk: 'balanced', automation: 'copilot', status: 'active',
  allocations: [{ companyId: 'meta', pct: 100, cashLeft: cash, tokenHeld: 0n }],
  permission: { usdcCap: cash, periodDays: 30, expires: '2027-01-01T00:00:00Z', hash: 'h', tokenPermissions: [] },
})
const intent = (state: OrderIntent['state']): OrderIntent => ({
  key: 'k1', bucketId: 'p2', companyId: 'meta', action: 'buy', usdcAmount: 1_250_000n,
  route: 'execute', stockScoreId: 's', inputs: '{}', trace: [], state, engineVersion: 't',
} as OrderIntent)
const trade = (amountOut: bigint): Trade => ({
  id: 'trade_k1', intentKey: 'k1', bucketId: 'p2', companyId: 'meta', txHash: '0xswap', userOpHash: 'op',
  amountIn: 1_250_000n, amountOut, price: 1, fees: { gasSponsored: true, slippageBps: 30 },
})

describe('applyFillToBook', () => {
  const book = () => ({ bucket: plan('p1', 10_000_000n), buckets: [plan('p1', 10_000_000n), plan('p2', 20_000_000n)], intents: [intent('created')], trades: [] as Trade[] })

  it('moves cash into shares on the intent\'s plan only, in buckets and not the other plan', () => {
    const out = applyFillToBook(book(), intent('confirmed'), trade(1_801n))
    const [p1, p2] = out.buckets as Bucket[]
    expect(p2!.allocations[0]).toMatchObject({ cashLeft: 18_750_000n, tokenHeld: 1_801n })
    expect(p1!.allocations[0]).toMatchObject({ cashLeft: 10_000_000n, tokenHeld: 0n })
    expect((out.bucket as Bucket).allocations[0]!.tokenHeld).toBe(0n) // active plan is p1
    expect(out.trades).toHaveLength(1)
    expect((out.intents as OrderIntent[])[0]!.state).toBe('confirmed')
  })

  it('recording the same fill again replaces it instead of counting it twice', () => {
    const first = applyFillToBook(book(), intent('confirmed'), trade(0n)) // saved without the amount
    const repaired = applyFillToBook(first, intent('confirmed'), trade(1_801n))
    expect(repaired.trades).toHaveLength(1)
    expect((repaired.buckets as Bucket[])[1]!.allocations[0]).toMatchObject({ cashLeft: 18_750_000n, tokenHeld: 1_801n })
  })

  it('a failed trade only updates the intent', () => {
    const out = applyFillToBook(book(), intent('failed'), null)
    expect(out.trades).toEqual([])
    expect((out.buckets as Bucket[])[1]!.allocations[0]!.cashLeft).toBe(20_000_000n)
    expect((out.intents as OrderIntent[])[0]!.state).toBe('failed')
  })
})
