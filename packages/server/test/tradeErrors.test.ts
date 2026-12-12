import { describe, expect, it } from 'vitest'
import {
  TradeError,
  classifyTradeError,
  errorFromTrace,
  tradeErrorBody,
  traceErrorLine,
} from '@broke-agent/contracts'
import { checkLines, whySentence, outcomeOf } from '../../../apps/web/src/functions/decisionCopy.ts'
import type { DecisionRow } from '../src/types.ts'

describe('trade error codes', () => {
  it('maps the failures seen in testing to codes', () => {
    expect(classifyTradeError(new Error('gas required exceeds allowance (0)')).code).toBe('GAS_LOW')
    expect(classifyTradeError(new Error('insufficient funds for gas * price + value')).code).toBe('GAS_LOW')
    expect(classifyTradeError(new Error('Failed query: select * from wallet_books')).code).toBe('DB_UNREACHABLE')
    expect(classifyTradeError(new Error('getaddrinfo ENOTFOUND db.example.com')).code).toBe('DB_UNREACHABLE')
    expect(classifyTradeError(new Error('ERC20: transfer amount exceeds balance')).code).toBe('USDC_LOW')
    expect(classifyTradeError(new Error('execution reverted: STF')).code).toBe('SWAP_REVERTED')
    expect(classifyTradeError(new Error('SPENDER_PRIVATE_KEY is not set')).code).toBe('SETTLE_UNAVAILABLE')
    expect(classifyTradeError(new Error('something odd')).code).toBe('TRADE_FAILED')
  })

  it('keeps the code and details of our own errors', () => {
    const err = new TradeError('SPEND_LIMIT_USED', 'raw', { needMicro: '2000000', haveMicro: '500000' })
    const c = classifyTradeError(err)
    expect(c.code).toBe('SPEND_LIMIT_USED')
    expect(tradeErrorBody(c.code, c.details).message).toBe('This trade needs $2.00 but $0.50 is left on your spend limit.')
  })

  it('round-trips a code through an intent trace', () => {
    const trace = ['created: buy', 'gas required exceeds allowance (0)', traceErrorLine('GAS_LOW'), 'tx:spend 0xabc']
    const body = errorFromTrace(trace)
    expect(body?.code).toBe('GAS_LOW')
    expect(body?.retryable).toBe(true)
    expect(body?.message).toMatch(/Nothing was spent/)
    expect(errorFromTrace(['created: buy'])).toBeNull()
  })

  it('only claims USDC came back when the refund landed', () => {
    expect(tradeErrorBody('SWAP_REVERTED', { refunded: true }).message).toMatch(/back in your wallet/)
    expect(tradeErrorBody('SWAP_REVERTED', { refunded: false }).message).toMatch(/held safely/)
  })
})

describe('decision copy', () => {
  const base: DecisionRow = {
    id: 's1', companyId: 'meta', bucketId: 'b1', planName: 'Growth', asOf: '2026-12-12T15:00:00.000Z',
    action: 'hold', gate: 75, S: 0.2, E: 0.1, D: 0, R: 0.05, F: 0.12,
    trace: [
      { step: 'bucket_active', passed: true, detail: 'Bucket is active' },
      { step: 'token_not_paused', passed: true, detail: 'Token is not paused' },
      { step: 'evidence', passed: false, detail: 'Too little evidence: E = 0.10, needs 0.3' },
    ],
    intent: null, news: [],
  }

  it('says why a hold happened in one sentence', () => {
    expect(whySentence(base, 'META')).toBe("There was no recent news, and META's price trend is neutral. It held because there wasn't enough trusted news yet.")
    expect(checkLines(base.trace, 'META').at(-1)).toEqual({ ok: false, text: "Held: there wasn't enough trusted news yet" })
    expect(outcomeOf(base).label).toBe('Held')
  })

  it('counts distinct sources behind a buy and shows a failed trade\'s next step', () => {
    const buy: DecisionRow = {
      ...base, action: 'buy', E: 0.9, S: 0.8, R: 0.1, F: 0.45,
      trace: [{ step: 'once_per_day', passed: false, detail: 'Already bought this stock today' }],
      news: [{ id: 'c1', claim: 'Meta beat earnings.', direction: 1, validity: 90, sources: [
        { publisher: 'SEC', url: 'https://sec.gov/a', tier: 0, publishedAt: '' },
        { publisher: 'Reuters', url: 'https://reuters.com/a', tier: 1, publishedAt: '' },
        { publisher: 'Bloomberg', url: 'https://bloomberg.com/a', tier: 1, publishedAt: '' },
      ] }],
      intent: { key: 'k', state: 'failed', route: 'suggest', usdcAmount: '1250000', reason: null, trace: [traceErrorLine('GAS_LOW')] },
    }
    expect(whySentence(buy, 'META')).toMatch(/^Three sources reported "Meta beat earnings"/)
    expect(checkLines(buy.trace, 'META')[0].text).toBe('Held: you already bought META today')
    expect(outcomeOf(buy)).toMatchObject({ label: 'Failed', tone: 'danger' })
  })
})
