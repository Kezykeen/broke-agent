import { describe, expect, it } from 'vitest'
import type { OrderIntent } from '@broke-agent/contracts'
import { executeIntent } from '../src/execute.ts'

// The server never fills the browser's live price cache, so nothing after a landed
// swap may depend on it. This is the bug that reported a successful $1.25 META buy
// (Dec 12, tx 0x5269f49d…) as failed and left it out of the trade history.
const intent = (over: Partial<OrderIntent> = {}): OrderIntent => ({
  key: 'k1', bucketId: 'b1', companyId: 'meta', action: 'buy', usdcAmount: 1_250_000n,
  route: 'execute', stockScoreId: 's1', inputs: '{}', trace: [], state: 'created',
  engineVersion: 'test', createdAt: '2026-12-12T18:00:00.000Z', updatedAt: '2026-12-12T18:00:00.000Z',
  ...over,
} as OrderIntent)

describe('executeIntent on the server (no live price cache)', () => {
  it('a landed swap is confirmed and recorded, using the amount actually delivered', async () => {
    const r = await executeIntent(intent(), {
      requireOnchain: true, delayMs: 0,
      settle: async () => ({ txHash: '0xswap', userOpHash: 'op', amountOut: 1_801n }),
    })
    expect(r.intent.state).toBe('confirmed')
    expect(r.settlement).toBe('onchain')
    expect(r.trade?.txHash).toBe('0xswap')
    expect(r.trade?.amountOut).toBe(1_801n)
    expect(r.trade?.price).toBeCloseTo(1_250_000 / 1_801)
  })

  it('still confirms when the delivered amount could not be read', async () => {
    const r = await executeIntent(intent(), {
      requireOnchain: true, delayMs: 0,
      settle: async () => ({ txHash: '0xswap', userOpHash: 'op' }),
    })
    expect(r.intent.state).toBe('confirmed')
    expect(r.trade?.txHash).toBe('0xswap')
  })

  it('a swap that throws is failed with a code, never confirmed', async () => {
    const r = await executeIntent(intent(), {
      requireOnchain: true, delayMs: 0,
      settle: async () => { throw new Error('execution reverted') },
    })
    expect(r.intent.state).toBe('failed')
    expect(r.trade).toBeUndefined()
    expect(r.intent.trace.at(-1)).toMatch(/^error:/)
  })
})
