import type { MicroUsdc, PaidFetch, X402Receipt } from '@broke-agent/contracts'
import { BudgetTracker } from './budget.ts'
import { usdcToMicro } from './money.ts'

export type PaidFetchOptions = {
  budget: BudgetTracker
  /** Who pays — wallet address when connected, or a demo payer id */
  payer: string
  /** Default max price when caller omits / for demo endpoints */
  defaultMaxPrice?: MicroUsdc
  /** Persist each receipt */
  onReceipt?: (receipt: X402Receipt) => void
  /**
   * `server` — POST /api/x402/pay (production path).
   * `local` — budget gate + resolvePayload only (tests / offline).
   */
  mode?: 'server' | 'local'
  /** Demo / route price table keyed by URL pathname (or full URL) */
  priceTable?: Record<string, MicroUsdc>
  /** Live data resolver — used in local mode after budget charge */
  resolvePayload?: (url: string, purpose: X402Receipt['purpose']) => Promise<unknown>
  /** Production: call the x402 pay API */
  serverPay?: (input: {
    url: string
    maxPrice: MicroUsdc
    purpose: X402Receipt['purpose']
    runId: string
    budgetRemaining: MicroUsdc
  }) => Promise<{
    receipt: X402Receipt
    payload: unknown
    settlement: 'cdp' | 'offchain-budget'
  }>
}

const DEFAULT_PRICES: Record<string, MicroUsdc> = {
  '/api/market/quote': usdcToMicro(0.02),
  '/api/market/filing': usdcToMicro(0.05),
  '/api/market/metrics': usdcToMicro(0.08),
  '/demo/finnhub/quote': usdcToMicro(0.02),
  '/demo/neynar/cast': usdcToMicro(0.01),
  '/demo/edgar/filing': usdcToMicro(0.05),
  '/demo/research/metrics': usdcToMicro(0.08),
}

function priceFor(url: string, table: Record<string, MicroUsdc>): MicroUsdc {
  try {
    const path = url.startsWith('http') ? new URL(url).pathname : url.split('?')[0]!
    return table[path] ?? table[url] ?? usdcToMicro(0.03)
  } catch {
    return table[url] ?? usdcToMicro(0.03)
  }
}

function receiptId(): string {
  return `x402_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * I8 — paidFetch for data calls.
 * Production path charges via `/api/x402/pay`; local mode is budget-only.
 */
export function createPaidFetch(opts: PaidFetchOptions): PaidFetch {
  const mode = opts.mode ?? 'server'
  const table = { ...DEFAULT_PRICES, ...opts.priceTable }

  return async (url, { maxPrice, purpose, runId }) => {
    const price = priceFor(url, table)
    const cap = maxPrice ?? opts.defaultMaxPrice ?? usdcToMicro(0.1)

    if (price > cap) {
      throw new Error(`x402 price ${price} exceeds maxPrice ${cap}`)
    }

    const remaining = await opts.budget.remaining('data')
    if (price > remaining) {
      throw new Error('data budget exceeded')
    }

    if (mode === 'server') {
      if (!opts.serverPay) {
        throw new Error(
          'x402 server pay not wired — pass serverPay or use mode: \"local\"',
        )
      }
      const paid = await opts.serverPay({
        url,
        maxPrice: cap,
        purpose,
        runId,
        budgetRemaining: remaining,
      })
      opts.budget.charge(BigInt(paid.receipt.amount))
      opts.onReceipt?.(paid.receipt)

      const response = new Response(JSON.stringify(paid.payload), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-payment-receipt-id': paid.receipt.id,
          'x-payment-amount': paid.receipt.amount.toString(),
          'x-payment-settlement': paid.settlement,
        },
      })
      return { response, receipt: paid.receipt }
    }

    opts.budget.charge(price)

    const receipt: X402Receipt = {
      id: receiptId(),
      runId,
      payer: opts.payer,
      url,
      amount: price,
      txHash: `budget_${receiptId().replace(/\W/g, '')}`,
      purpose,
    }
    opts.onReceipt?.(receipt)

    const payload = opts.resolvePayload
      ? await opts.resolvePayload(url, purpose)
      : await localPayload(url, purpose)

    const response = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-payment-receipt-id': receipt.id,
        'x-payment-amount': receipt.amount.toString(),
        'x-payment-settlement': 'offchain-budget',
      },
    })

    return { response, receipt }
  }
}

async function localPayload(url: string, purpose: X402Receipt['purpose']) {
  const path = url.startsWith('http') ? new URL(url).pathname : url
  const at = new Date().toISOString()

  if (path.includes('quote') || path.includes('metrics')) {
    return {
      purpose,
      source: 'local-budget',
      at,
      quote: { dexPrice: 891.2, nav: 888.4, gap: 0.0031, stale: false, reference: 'nav' },
    }
  }
  if (path.includes('cast') || path.includes('neynar')) {
    return {
      purpose,
      source: 'local-budget',
      at,
      items: [{ publisher: 'neynar', title: 'NVDA guidance chatter', tier: 2 }],
      note: 'Neynar is Alex’s lane — placeholder until collector ships',
    }
  }
  if (path.includes('edgar') || path.includes('filing')) {
    return {
      purpose,
      source: 'local-budget',
      at,
      filing: { form: '8-K', title: 'Item 2.02 Results of Operations' },
    }
  }
  return { purpose, source: 'local-budget', at, ok: true }
}
