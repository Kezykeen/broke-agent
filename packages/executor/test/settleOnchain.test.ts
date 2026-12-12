// The on-chain buy against a scripted fake chain: every path that moves money,
// and every path that must not. No RPC: the clients are injected.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TradeError, type OrderIntent } from '@broke-agent/contracts'
import type { Account, PublicClient, WalletClient } from 'viem'
import { base } from 'viem/chains'
import { createOnchainSettlement, TRANSFER_TOPIC, type SettleStep } from '../src/settleOnchain.ts'

vi.mock('@base-org/account/spend-permission', () => ({
  getPermissionStatus: async () => ({ isActive: true, isRevoked: false, isExpired: false, remainingSpend: 100_000_000n }),
  prepareSpendCallData: async () => [{ to: '0x000000000000000000000000000000000000beef', data: '0x01', value: 0n }],
}))

const USER = '0x1111111111111111111111111111111111111111'
const TOKEN = { address: '0x2222222222222222222222222222222222222222' as const, decimals: 18 }
const POOL = '0x3333333333333333333333333333333333333333'
const ROUTER = '0x2626664c2603336E57B271c5C0b26F421741e481'
const pad = (a: string) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`
// The 12 Dec META buy: $1.25 bought 0.00180142 META (18 decimals) = 1801 micro-shares.
const DELIVERED_RAW = 1_801_420_000_000_000n

type Script = {
  swapReceipt?: 'success' | 'reverted' | 'timeout' | 'nothing-delivered'
  swapSendError?: string
  refundFails?: boolean
  routerHasCode?: boolean
  noPool?: boolean
  estimateLagTimes?: number
}

function fakeChain(script: Script = {}) {
  const sent: { kind: string; hash: string }[] = []
  let n = 0
  let lag = script.estimateLagTimes ?? 0
  const hashFor = (kind: string) => {
    const hash = `0x${(++n).toString(16).padStart(64, '0')}`
    sent.push({ kind, hash })
    return hash as `0x${string}`
  }
  const kindOf = (hash: string) => sent.find((s) => s.hash === hash)?.kind

  const publicClient = {
    getCode: async () => (script.routerHasCode === false ? '0x' : '0x6080'),
    readContract: async () => 50_000_000n, // user USDC balance
    getBalance: async () => 10n ** 18n,
    getGasPrice: async () => 1_000_000n,
    simulateContract: async () => {
      if (script.noPool) throw new Error('no pool')
      return { result: [DELIVERED_RAW, 0n, 0, 0n] }
    },
    waitForTransactionReceipt: async ({ hash }: { hash: string }) => {
      const kind = kindOf(hash)
      if (kind === 'swap') {
        if (script.swapReceipt === 'timeout') throw new Error('Timed out while waiting for transaction')
        if (script.swapReceipt === 'reverted') return { status: 'reverted', logs: [], transactionHash: hash }
        if (script.swapReceipt === 'nothing-delivered') return { status: 'success', logs: [], transactionHash: hash }
        return {
          status: 'success', transactionHash: hash,
          logs: [{ address: TOKEN.address, topics: [TRANSFER_TOPIC, pad(POOL), pad(USER)], data: `0x${DELIVERED_RAW.toString(16)}` }],
        }
      }
      if (kind === 'refund' && script.refundFails) return { status: 'reverted', logs: [], transactionHash: hash }
      return { status: 'success', logs: [], transactionHash: hash }
    },
    getTransactionReceipt: async () => ({ status: 'success', logs: [] }),
  } as unknown as PublicClient

  const walletClient = {
    chain: base,
    sendTransaction: async (req: { to: string }) => {
      const isSwap = req.to.toLowerCase() === ROUTER.toLowerCase()
      if (isSwap && lag > 0) { lag--; throw new Error('Execution reverted for an unknown reason (estimateGas)') }
      if (isSwap && script.swapSendError) throw new Error(script.swapSendError)
      return hashFor(isSwap ? 'swap' : 'spend')
    },
    writeContract: async (req: { functionName: string }) => hashFor(req.functionName === 'approve' ? 'approve' : 'refund'),
  } as unknown as WalletClient

  return { sent, clients: () => ({ publicClient, walletClient, account: { address: '0x4444444444444444444444444444444444444444' } as Account }) }
}

const intent = (over: Partial<OrderIntent> = {}): OrderIntent => ({
  key: 'k1', bucketId: 'b1', companyId: 'meta', action: 'buy', usdcAmount: 1_250_000n,
  route: 'execute', stockScoreId: 's1', inputs: '{}', trace: [], state: 'submitted', engineVersion: 'test',
  ...over,
} as OrderIntent)

function run(script: Script = {}, over: Partial<OrderIntent> = {}) {
  const chain = fakeChain(script)
  const steps: [SettleStep, string][] = []
  const settle = createOnchainSettlement({ resolveToken: async () => TOKEN, clients: chain.clients, retryDelayMs: 0 })
  const result = settle(intent(over), { userId: USER, spendPermission: { permission: { spender: '0x4444' } }, onStep: (s, h) => steps.push([s, h]) })
  return { chain, steps, result }
}

const codeOf = async (p: Promise<unknown>) => {
  try { await p } catch (err) { return { code: (err as TradeError).code, details: (err as TradeError).details, message: (err as Error).message } }
  throw new Error('expected the settlement to throw')
}

beforeEach(() => {
  process.env.SPENDER_PRIVATE_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
  delete process.env.SWAP_ROUTER_ADDRESS
  delete process.env.SPEND_SWAPPER_ADDRESS
  delete process.env.APP_NETWORK
})

describe('on-chain buy', () => {
  it('pulls, approves and swaps, and reports the shares actually delivered', async () => {
    const { result, steps, chain } = run()
    const r = await result
    expect(chain.sent.map((s) => s.kind)).toEqual(['spend', 'approve', 'swap'])
    expect(steps.map(([s]) => s)).toEqual(['spend', 'approve', 'swap_sent', 'swap'])
    expect(r.amountOut).toBe(1_801n)
    expect(r.txHash).toBe(chain.sent[2]!.hash)
  })

  it('retries a swap whose gas estimate hit a lagging RPC node', async () => {
    const { result, chain } = run({ estimateLagTimes: 2 })
    expect((await result).amountOut).toBe(1_801n)
    expect(chain.sent.filter((s) => s.kind === 'swap')).toHaveLength(1)
  })

  it('refunds the USDC when the swap reverts, and says so', async () => {
    const { result, steps, chain } = run({ swapReceipt: 'reverted' })
    const err = await codeOf(result)
    expect(err).toMatchObject({ code: 'SWAP_REVERTED', details: { refunded: true } })
    expect(chain.sent.map((s) => s.kind)).toEqual(['spend', 'approve', 'swap', 'refund'])
    expect(steps.at(-1)?.[0]).toBe('refund')
  })

  it('refunds when a "successful" swap delivered no stock', async () => {
    const err = await codeOf(run({ swapReceipt: 'nothing-delivered' }).result)
    expect(err).toMatchObject({ code: 'SWAP_REVERTED', details: { refunded: true } })
  })

  it('never claims a refund that did not land', async () => {
    const err = await codeOf(run({ swapReceipt: 'reverted', refundFails: true }).result)
    expect(err).toMatchObject({ code: 'SWAP_REVERTED', details: { refunded: false } })
    expect(err.message).toMatch(/REFUND FAILED/)
  })

  it('does NOT refund a swap that was sent but never confirmed: it may still land', async () => {
    const { result, chain } = run({ swapReceipt: 'timeout' })
    const err = await codeOf(result)
    expect(err.code).toBe('SETTLE_PENDING')
    expect(chain.sent.map((s) => s.kind)).toEqual(['spend', 'approve', 'swap'])
  })

  it('does NOT refund when sending the swap failed in a way that may have broadcast it', async () => {
    const { result, chain } = run({ swapSendError: 'fetch failed: socket hang up' })
    expect((await codeOf(result)).code).toBe('SETTLE_PENDING')
    expect(chain.sent.map((s) => s.kind)).not.toContain('refund')
  })

  it('sends nothing when the router has no contract (wrong network address)', async () => {
    const { result, chain } = run({ routerHasCode: false })
    expect((await codeOf(result)).code).toBe('SETTLE_UNAVAILABLE')
    expect(chain.sent).toEqual([])
  })

  it('sends nothing when no pool quotes the pair', async () => {
    const { result, chain } = run({ noPool: true })
    expect((await codeOf(result)).code).toBe('SWAP_REVERTED')
    expect(chain.sent).toEqual([])
  })

  it('refuses a sell before any transaction: the permission only covers USDC', async () => {
    const { result, chain } = run({}, { action: 'sell', usdcAmount: undefined, tokenAmount: 1_000n })
    expect((await codeOf(result)).code).toBe('SELL_IN_WALLET')
    expect(chain.sent).toEqual([])
  })
})
