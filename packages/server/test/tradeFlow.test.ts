// The whole trade path, end to end, on a real migrated Postgres (PGlite):
//
//   admin "Fake news scenario" on the wallet's own plan  →  suggestion in Approvals
//   →  POST /api/trades/execute (signed by the wallet)    →  settle on Base
//   →  order_intents, wallet book (trade + holdings), trade_events  →  Admin → Trades
//
// Only the Base transactions are faked (settleDb is mocked); everything else is
// the code that runs in production. Each case is a failure we hit for real.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { privateKeyToAccount } from 'viem/accounts'
import type { Bucket, OrderIntent, Trade, WalletSnapshot } from '@broke-agent/contracts'
import { createTestDb } from '@broke-agent/db/pg/testing'
import {
  bucketAllocations, companies, orderIntents, researchSignals, tokenMarks, tokens, tradeEvents, type SystemDb,
} from '@broke-agent/db/pg'
import { readBookRecord, writeBookRecord } from '@broke-agent/db'
import { seedSources, type ListeningDeps } from '@broke-agent/listening'
import { SIGNAL_VERSION } from '@broke-agent/research'
import { recordLandedTrade } from '@broke-agent/executor/onchain'
import { runScenario } from '../../scheduler/src/scenarios.ts'
import { fakeCheck, fakeEmbed, fakeInfer } from '../../listening/test/fakes.ts'
import { handleTradesApi } from '../src/trades.ts'
import { listAdminTrades } from '../src/adminTrades.ts'
import { buildAuthMessage } from '../src/walletAuth.ts'

// --- the test database stands in for POSTGRES_URL --------------------------------
const h = vi.hoisted(() => ({
  db: null as unknown,
  mode: 'landed' as 'landed' | 'refunded' | 'pending',
  settleCalls: 0,
}))
vi.mock('../../db/src/pg/client.ts', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../db/src/pg/client.ts')>()
  return { ...mod, getPgDb: () => h.db }
})

// --- Base, faked: each mode is one real outcome of settleOnchain -----------------
const tx = (n: number) => `0x${n.toString(16).padStart(64, '0')}`
vi.mock('../../executor/src/settleDb.ts', async () => {
  const { TradeError: TE } = await import('@broke-agent/contracts')
  return {
    createDbOnchainSettlement: () => { throw new Error('not used') },
    bindDbSettlement: (_db: unknown, ctx: { onStep?: (s: string, h: string) => void }) => async () => {
      h.settleCalls++
      ctx.onStep?.('spend', tx(1))
      ctx.onStep?.('approve', tx(2))
      ctx.onStep?.('swap_sent', tx(3))
      if (h.mode === 'pending') throw new TE('SETTLE_PENDING', `swap ${tx(3)} was sent but no receipt came back`)
      if (h.mode === 'refunded') {
        ctx.onStep?.('refund', tx(4))
        throw new TE('SWAP_REVERTED', 'swap failed after the USDC was pulled; refunded to the user', { refunded: true })
      }
      ctx.onStep?.('swap', tx(3))
      return { txHash: tx(3), userOpHash: 'spend_op', amountOut: 1_801n }
    },
  }
})

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const wallet = privateKeyToAccount('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')
const USER = wallet.address.toLowerCase()
const ASOF = new Date('2026-12-08T15:00:00Z')
const usdc = (d: number) => BigInt(Math.round(d * 1e6))
const deps = (): ListeningDeps => ({ infer: fakeInfer(), embed: fakeEmbed, checkCluster: fakeCheck(), now: () => new Date('2026-12-08T14:00:00Z'), env: {} })
const walletState = async (b: { id: string }): Promise<WalletSnapshot> =>
  ({ bucketId: b.id, usdcBalance: usdc(100), allowanceLeft: usdc(100), authorized: true, at: ASOF.toISOString() })

let db: SystemDb
let close: () => Promise<void>

const plan = (tokenHeld = 0n): Bucket => ({
  id: 'plan_1', userId: USER, name: 'Big Tech', usdcTotal: usdc(100), risk: 'balanced', automation: 'copilot', status: 'active',
  allocations: [{ companyId: 'nvda', pct: 100, cashLeft: usdc(100), tokenHeld }],
  permission: { usdcCap: usdc(100), periodDays: 30, expires: '2027-01-07T00:00:00Z', hash: 'h', tokenPermissions: ['trade:nvda'] },
})

async function saveBook(tokenHeld = 0n) {
  const p = plan(tokenHeld)
  await writeBookRecord(USER, {
    bucket: p, buckets: [p], activeBucketId: p.id, intents: [], trades: [], receipts: [], scores: [], budget: null,
    capSpendOffset: 0n, spendPermission: { permission: { spender: '0xspender' }, signature: '0x' }, watchedSymbols: [],
  })
}

async function signed() {
  const ts = Math.floor(Date.now() / 1000)
  const signature = await wallet.signMessage({ message: buildAuthMessage(USER, ts) })
  return { 'x-broke-address': USER, 'x-broke-timestamp': String(ts), 'x-broke-signature': signature }
}

const approve = async (intentKey: string) =>
  (await handleTradesApi('POST', '/api/trades/execute', new URLSearchParams(), JSON.stringify({ userId: USER, intentKey }), await signed()))!

/** Run the admin scenario on the wallet's own plan and return the suggestion it made. */
async function scenario(kind: 'buy' | 'sell'): Promise<string> {
  const r = await runScenario(db, deps(), kind, 'nvda', ASOF, { wallet: USER, walletState })
  expect(r).toMatchObject({ target: 'your plan', got: kind, intent: { action: kind, route: 'suggest' } })
  const [row] = await db.select().from(orderIntents)
  return row!.key
}

const body = (r: { body: unknown }) => r.body as {
  ok?: boolean; code?: string; failure: { code: string; message: string } | null
  intent: OrderIntent; trade: Trade | null; record: { trades: Trade[]; buckets: Bucket[] }
}

beforeEach(async () => {
  ({ db, close } = await createTestDb())
  h.db = db
  h.mode = 'landed'
  h.settleCalls = 0
  await db.insert(companies).values({ id: 'nvda', ticker: 'NVDA', isin: 'US67066G1040', name: 'NVIDIA Corporation', aliases: ['NVDA', 'Nvidia'], cik: 1045810, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' })
  await db.insert(tokens).values({ address: '0x2222222222222222222222222222222222222222', companyId: 'nvda', symbol: 'NVDAx', decimals: 18, multiplierWad: 10n ** 18n, navFeedAddress: '0xF', updatedAt: '2026-12-01T00:00:00Z' })
  await db.insert(tokenMarks).values({ token: '0x2222222222222222222222222222222222222222', slot: '2026-12-08T14:45:00Z', companyId: 'nvda', dex: usdc(190.4), nav: usdc(190), gap: 0.0021,
    stale: false, paused: false, referenceSource: 'nav', multiplierWad: 10n ** 18n, readAt: '2026-12-08T14:45:00Z' })
  await db.insert(researchSignals).values({ companyId: 'nvda', date: '2026-12-07', signalVersion: SIGNAL_VERSION, R: 0.2, components: {},
    metrics: { ma50: 180, ma200: 160, ret12m: 0.35, vol30: 0.45, vol90: 0.5, drawdown: 0.08, beta: 1.7 }, eventSensitivity: [] })
  await seedSources(db)
})
afterEach(async () => { await close() })

describe('admin scenario → Approve → real trade', () => {
  it('lands, and shows in the trade history, the plan\'s holdings and Admin → Trades', async () => {
    await saveBook()
    const key = await scenario('buy')
    const [suggested] = await db.select().from(orderIntents)
    const spend = suggested!.usdcAmount!

    const res = await approve(key)
    expect(res.status).toBe(200)
    const b = body(res)
    expect(b.failure).toBeNull()
    expect(b.intent.state).toBe('confirmed')
    expect(b.trade).toMatchObject({ txHash: tx(3), amountOut: { __bigint: '1801' } }) // the API's bigint wire format

    // The wallet book the app reads: trade in history, shares on the plan in `buckets`.
    const book = await readBookRecord(USER)
    expect((book!.trades as Trade[]).map((t) => [t.intentKey, t.txHash, t.amountOut])).toEqual([[key, tx(3), 1_801n]])
    const [line] = (book!.buckets as Bucket[])[0]!.allocations
    expect(line).toMatchObject({ cashLeft: usdc(100) - spend, tokenHeld: 1_801n })

    // Postgres: the intent is done and decisions see the new holding.
    const [row] = await db.select().from(orderIntents).where(eq(orderIntents.key, key))
    expect(row).toMatchObject({ state: 'confirmed', route: 'execute' })
    const [alloc] = await db.select().from(bucketAllocations).where(eq(bucketAllocations.bucketId, 'plan_1'))
    expect(alloc).toMatchObject({ tokenHeld: 1_801n, cashLeft: usdc(100) - spend })

    // Every step is on record for the admin page.
    const events = await db.select().from(tradeEvents).where(eq(tradeEvents.intentKey, key))
    expect(events.map((e) => `${e.step}:${e.status}`)).toEqual(['execute:start', 'spend:landed', 'approve:landed', 'swap_sent:sent', 'swap:landed', 'execute:confirmed'])

    const [adminRow] = await listAdminTrades(db)
    expect(adminRow).toMatchObject({
      intentKey: key, userId: USER, planName: 'Big Tech', companyId: 'nvda', action: 'buy', state: 'confirmed',
      scenario: true, amountOut: '1801', txHash: tx(3), failure: null,
    })
    expect(adminRow!.steps.map(([s]) => s)).toEqual(['spend', 'approve', 'swap_sent', 'swap'])
  })

  it('approving twice (double click, two tabs) never buys twice', async () => {
    await saveBook()
    const key = await scenario('buy')
    const [a, b] = await Promise.all([approve(key), approve(key)])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(h.settleCalls).toBe(1)
    expect((await approve(key)).status).toBe(409) // and not again once it is done
    expect(((await readBookRecord(USER))!.trades as Trade[])).toHaveLength(1)
  })

  it('a reverted swap is refunded: failed with its reason, holdings untouched', async () => {
    await saveBook()
    const key = await scenario('buy')
    h.mode = 'refunded'
    const b = body(await approve(key))
    expect(b.intent.state).toBe('failed')
    expect(b.failure).toMatchObject({ code: 'SWAP_REVERTED', message: expect.stringMatching(/back in your wallet/) })
    const book = await readBookRecord(USER)
    expect(book!.trades).toEqual([])
    expect((book!.buckets as Bucket[])[0]!.allocations[0]!.cashLeft).toBe(usdc(100))
    const [adminRow] = await listAdminTrades(db)
    expect(adminRow).toMatchObject({ state: 'failed', failure: { code: 'SWAP_REVERTED' }, txHash: null })
    expect(adminRow!.steps.at(-1)).toEqual(['refund', tx(4)])
  })

  it('a swap sent but never confirmed stays in flight and cannot be approved or retried again', async () => {
    await saveBook()
    const key = await scenario('buy')
    h.mode = 'pending'
    const b = body(await approve(key))
    expect(b.intent.state).toBe('submitted')
    expect(b.failure?.code).toBe('SETTLE_PENDING')
    h.mode = 'landed'
    expect((await approve(key)).status).toBe(409)
    const retry = await handleTradesApi('POST', '/api/trades/retry', new URLSearchParams(), JSON.stringify({ userId: USER, intentKey: key }), await signed())
    expect(retry!.status).toBe(409)
    expect(h.settleCalls).toBe(1)
  })

  it('a sell suggestion is refused before anything is sent (the agent may only spend USDC)', async () => {
    await saveBook(1_000_000n) // holds 1 share
    const key = await scenario('sell')
    const b = body(await approve(key))
    expect(h.settleCalls).toBe(0)
    expect(b.failure?.code).toBe('SELL_IN_WALLET')
    expect(b.intent.state).toBe('rejected')
    expect((await readBookRecord(USER))!.trades).toEqual([])
  })
})

describe('Admin → Record a landed trade', () => {
  // The 12 Dec META buy: the swap delivered, the server crashed recording it, and the
  // intent was left 'failed' with no trade. The admin records it from the transaction.
  async function crashedBuy() {
    await saveBook()
    const key = await scenario('buy')
    await db.update(orderIntents).set({ route: 'execute', state: 'failed', trace: ['settled on Base', 'no live mark for nvda', 'error:TRADE_FAILED'] })
    return key
  }
  const receipt = (to: string) => async () => ({
    status: 'success' as const,
    logs: [{ address: '0x2222222222222222222222222222222222222222', data: `0x${1_801_420_000_000_000n.toString(16)}`, // = 1801 micro-shares
      topics: [TRANSFER, `0x${'3'.repeat(64)}`, `0x${to.slice(2).padStart(64, '0')}`] }],
  })

  it('reads the transaction and saves it like a normal fill', async () => {
    const key = await crashedBuy()
    const out = await recordLandedTrade(db, { intentKey: key, txHash: tx(9), by: '0xadmin' }, receipt(USER))
    expect(out).toMatchObject({ userId: USER, amountOut: '1801' })
    const [row] = await db.select().from(orderIntents)
    expect(row!.state).toBe('confirmed')
    const book = await readBookRecord(USER)
    expect((book!.trades as Trade[])[0]).toMatchObject({ intentKey: key, txHash: tx(9), amountOut: 1_801n })
    expect((book!.buckets as Bucket[])[0]!.allocations[0]!.tokenHeld).toBe(1_801n)
    const [adminRow] = await listAdminTrades(db)
    expect(adminRow).toMatchObject({ state: 'confirmed', amountOut: '1801', failure: null })
  })

  it('refuses a transaction that sent the stock to someone else', async () => {
    const key = await crashedBuy()
    await expect(recordLandedTrade(db, { intentKey: key, txHash: tx(9), by: '0xadmin' }, receipt('0x6c6eae0000000000000000000000000000000000')))
      .rejects.toThrow(/sent no NVDA/)
    expect((await readBookRecord(USER))!.trades).toEqual([])
  })
})
