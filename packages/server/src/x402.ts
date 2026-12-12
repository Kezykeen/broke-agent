import {
  fetchLatestFiling,
  fetchYahooMetrics,
  fetchYahooQuote,
} from '@broke-agent/marketdata'
import { usdcToMicro } from '@broke-agent/x402'
import {
  cdpConfigured,
  appNetwork,
  x402AllowBudgetSettlement,
} from './config.ts'
import { requireWalletAuth } from './walletSession.ts'
import type {
  ApiResult,
  X402PayKind,
  X402PayRequest,
  X402PayResponse,
  X402StatusResponse,
} from './types.ts'

function json(status: number, body: unknown): ApiResult {
  return { status, body }
}

const PRICE_TABLE: Record<X402PayKind, bigint> = {
  quote: usdcToMicro(0.02),
  filing: usdcToMicro(0.05),
  metrics: usdcToMicro(0.08),
  cast: usdcToMicro(0.01),
}

function receiptId(): string {
  return `x402_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

async function resolvePayload(kind: X402PayKind, symbol: string): Promise<unknown> {
  if (kind === 'cast') {
    return {
      source: 'pending-alex',
      note: 'Neynar collector is Alex’s lane — not wired yet',
      at: new Date().toISOString(),
    }
  }
  if (kind === 'quote') return fetchYahooQuote(symbol)
  if (kind === 'filing') return fetchLatestFiling(symbol)
  if (kind === 'metrics') return fetchYahooMetrics(symbol)
  return { ok: true, at: new Date().toISOString() }
}

function pathFor(kind: X402PayKind, symbol: string): string {
  if (kind === 'cast') return '/api/listening/cast'
  if (kind === 'quote') return `/api/market/quote?symbol=${encodeURIComponent(symbol)}`
  if (kind === 'filing') return `/api/market/filing?symbol=${encodeURIComponent(symbol)}`
  return `/api/market/metrics?symbol=${encodeURIComponent(symbol)}`
}

/**
 * Real CDP settle needs a client-signed x402 paymentPayload (PAYMENT-SIGNATURE).
 * We never invent cdp_pending_* hashes — that lied about settlement.
 */
async function tryCdpSettle(input: {
  paymentPayload?: unknown
  priceMicro: bigint
}): Promise<string | null> {
  if (!cdpConfigured()) return null
  if (!input.paymentPayload) return null
  // Full CDP facilitator settle (verify+settle with paymentPayload) lands in a
  // follow-up once the client signs x402 requirements. Keys alone are not enough.
  void input.priceMicro
  return null
}

export async function handleX402Api(
  method: string,
  pathname: string,
  searchParams: URLSearchParams,
  bodyText?: string,
  headers?: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  const path = pathname.replace(/\/+$/, '') || '/'

  if (path === '/api/x402/health' && method === 'GET') {
    return json(200, {
      ok: true,
      service: 'broke-agent-x402',
      asOf: new Date().toISOString(),
    })
  }

  if (path === '/api/x402/status' && method === 'GET') {
    const configured = cdpConfigured()
    const network = appNetwork()
    const allowBudget = x402AllowBudgetSettlement()
    const body: X402StatusResponse = {
      ok: true,
      facilitator: configured ? 'cdp' : 'unavailable',
      network,
      environment: network === 'base' ? 'production' : 'development',
      configured,
      message: configured
        ? allowBudget
          ? 'CDP keys present — pay still needs x402 paymentPayload for on-chain settle; budget settlement allowed as fallback'
          : 'CDP keys present — pay requires signed x402 paymentPayload (fail closed without it)'
        : allowBudget
          ? 'CDP not configured — authenticated offchain-budget settlement with live market payloads'
          : 'CDP not configured — paidFetch fail closed until CDP keys + payment payload, or enable X402_ALLOW_BUDGET_SETTLEMENT',
      asOf: new Date().toISOString(),
    }
    return json(200, body)
  }

  if (path === '/api/x402/pay' && method === 'POST') {
    let req: X402PayRequest & { paymentPayload?: unknown }
    try {
      req = JSON.parse(bodyText || '{}') as X402PayRequest & {
        paymentPayload?: unknown
      }
    } catch {
      return json(400, { error: 'invalid JSON body' })
    }

    const kind = req.kind
    if (!kind || !(kind in PRICE_TABLE)) {
      return json(400, { error: 'kind must be quote|filing|metrics|cast' })
    }
    if (!req.payer || !req.runId || !req.purpose) {
      return json(400, { error: 'payer, runId, and purpose are required' })
    }

    const auth = await requireWalletAuth(headers ?? {}, req.payer)
    if ('error' in auth) {
      return json(auth.status, { error: auth.error, code: 'AUTH' })
    }

    const price = PRICE_TABLE[kind]
    const maxPrice = BigInt(req.maxPriceMicro || '0')
    const budgetLeft = BigInt(req.budgetRemainingMicro || '0')

    if (price > maxPrice) {
      return json(402, {
        error: `x402 price ${price} exceeds maxPrice ${maxPrice}`,
        code: 'X402_PRICE_CAP',
      })
    }
    if (price > budgetLeft) {
      return json(402, {
        error: 'data budget exceeded',
        code: 'X402_BUDGET',
      })
    }

    const symbol = (req.symbol || searchParams.get('symbol') || 'NVDA').toUpperCase()
    const cdpTx = await tryCdpSettle({
      paymentPayload: req.paymentPayload,
      priceMicro: price,
    })
    const allowBudget = x402AllowBudgetSettlement()

    if (!cdpTx && !allowBudget) {
      return json(503, {
        error: 'x402 facilitator settlement unavailable',
        code: 'X402_UNAVAILABLE',
        hint: configuredHint(),
      })
    }

    const settlement = cdpTx ? 'cdp' : 'offchain-budget'
    const id = receiptId()
    const url = pathFor(kind, symbol)

    let payload: unknown
    try {
      payload = await resolvePayload(kind, symbol)
    } catch (err) {
      return json(502, {
        error: err instanceof Error ? err.message : 'upstream market fetch failed',
        code: 'X402_UPSTREAM',
      })
    }

    const body: X402PayResponse = {
      ok: true,
      kind,
      priceMicro: price.toString(),
      settlement,
      receipt: {
        id,
        runId: req.runId,
        payer: auth.address,
        url,
        amount: price.toString(),
        txHash: cdpTx ?? `budget_${id}`,
        purpose: req.purpose,
      },
      payload,
      asOf: new Date().toISOString(),
    }
    return json(200, body)
  }

  if (method !== 'GET' && method !== 'POST') {
    return json(405, { error: 'method not allowed' })
  }

  return json(404, { error: `unknown x402 route ${path}` })
}

function configuredHint(): string {
  if (cdpConfigured()) {
    return 'Pass a signed x402 paymentPayload, or set X402_ALLOW_BUDGET_SETTLEMENT=true for labeled offchain settlement'
  }
  return 'Set CDP_API_KEY_ID + CDP_API_KEY_SECRET and paymentPayload, or X402_ALLOW_BUDGET_SETTLEMENT=true'
}
