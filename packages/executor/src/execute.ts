import {
  classifyTradeError,
  traceErrorLine,
  type OrderIntent,
  type Trade,
} from '@broke-agent/contracts'
import { isTerminal, transitionIntent } from './intentMachine.ts'
import { sharesForUsdc, spotUsdc } from './prices.ts'

export type ExecuteResult = {
  intent: OrderIntent
  trade?: Trade
  settlement: 'onchain' | 'book' | 'rejected'
}

export type SettlementAdapter = (intent: OrderIntent) => Promise<{
  txHash: string
  userOpHash: string
  /** Stock actually received, in 6-decimal micro-shares, read from the swap receipt. */
  amountOut?: bigint
}>

export type ExecuteOptions = {
  fail?: boolean
  delayMs?: number
  onProgress?: (intent: OrderIntent) => void
  /**
   * On-chain settlement. When omitted, fills update the book only and
   * record explicit `book_*` hashes — never fake 0x transaction ids.
   */
  settle?: SettlementAdapter
  /** Require settle adapter; fail closed if missing (production default). */
  requireOnchain?: boolean
}

/**
 * Intent settlement path for the book executor.
 * Advances: created → submitting → submitted → confirmed (or failed).
 */
export async function executeIntent(
  intent: OrderIntent,
  opts?: ExecuteOptions,
): Promise<ExecuteResult> {
  if (intent.action === 'hold') {
    return {
      intent: transitionIntent(intent, 'rejected', 'hold — nothing to execute'),
      settlement: 'rejected',
    }
  }

  if (intent.route === 'suggest') {
    return {
      intent: transitionIntent(intent, 'rejected', 'suggest route — awaiting user approval'),
      settlement: 'rejected',
    }
  }

  if (isTerminal(intent.state) && intent.state !== 'created') {
    return { intent, settlement: 'rejected' }
  }

  const requireOnchain = opts?.requireOnchain ?? false
  if (requireOnchain && !opts?.settle) {
    const failed = transitionIntent(
      intent,
      'failed',
      'on-chain settlement required — tokenized stock router / settle adapter not configured',
    )
    return {
      intent: { ...failed, trace: [...failed.trace, traceErrorLine('SETTLE_UNAVAILABLE')] },
      settlement: 'rejected',
    }
  }

  const delay = opts?.delayMs ?? 280
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const emit = (next: OrderIntent) => {
    opts?.onProgress?.(next)
    return next
  }

  let current = intent

  if (current.state === 'created') {
    current = emit(
      transitionIntent(
        current,
        'submitting',
        opts?.settle ? 'building userOp' : 'building book fill (router pending)',
      ),
    )
    await sleep(delay)
  }
  if (current.state === 'submitting') {
    current = emit(
      transitionIntent(
        current,
        'submitted',
        opts?.settle ? 'userOp submitted on Base' : 'book fill submitted',
      ),
    )
    await sleep(delay)
  }

  let txHash: string
  let userOpHash: string
  let settledOut: bigint | undefined
  let settlement: 'onchain' | 'book' = 'book'

  if (current.state === 'submitted') {
    if (opts?.fail) {
      current = emit(transitionIntent(current, 'failed', 'simulation reverted'))
      return { intent: current, settlement: 'rejected' }
    }

    if (opts?.settle) {
      try {
        const settled = await opts.settle(current)
        txHash = settled.txHash
        userOpHash = settled.userOpHash
        settledOut = settled.amountOut
        settlement = 'onchain'
        current = emit(transitionIntent(current, 'confirmed', 'settled on Base'))
      } catch (err) {
        // Raw text stays in the trace for admins; the code line is what the app shows.
        const { code, details, raw } = classifyTradeError(err)
        if (code === 'SETTLE_PENDING') {
          // Sent but unconfirmed: stay 'submitted' so nothing retries it into a second buy.
          current = emit({ ...current, trace: [...current.trace, raw, traceErrorLine(code, details)] })
          return { intent: current, settlement: 'rejected' }
        }
        const failed = transitionIntent(current, 'failed', raw)
        current = emit({ ...failed, trace: [...failed.trace, traceErrorLine(code, details)] })
        return { intent: current, settlement: 'rejected' }
      }
    } else {
      txHash = `book_${current.key}`
      userOpHash = `book_op_${current.key}`
      current = emit(
        transitionIntent(
          current,
          'confirmed',
          'book fill confirmed — tokenized stock router not deployed',
        ),
      )
    }
  } else {
    return { intent: current, settlement: 'rejected' }
  }

  // The trade has settled: nothing below may throw. The server has no live price
  // cache (that lives in the browser), so use what the swap actually delivered and
  // fall back to the cached mark only when there is one.
  const usdcAmount = current.usdcAmount ?? 0n
  const tryOr = <T,>(f: () => T, fallback: T): T => { try { return f() } catch { return fallback } }
  const amountOut =
    settledOut && settledOut > 0n
      ? settledOut
      : current.tokenAmount && current.tokenAmount > 0n
        ? current.tokenAmount
        : tryOr(() => sharesForUsdc(current.companyId, usdcAmount), 0n)
  const price =
    amountOut > 0n && usdcAmount > 0n
      ? Number(usdcAmount) / Number(amountOut)
      : tryOr(() => spotUsdc(current.companyId), 0)

  const trade: Trade = {
    id: `trade_${current.key}`,
    intentKey: current.key,
    userAction: current.action === 'sell' ? 'sell' : undefined,
    bucketId: current.bucketId,
    companyId: current.companyId,
    txHash,
    userOpHash,
    amountIn: usdcAmount,
    amountOut,
    price,
    fees: { gasSponsored: settlement === 'onchain', slippageBps: 30 },
    at: new Date().toISOString(),
  }

  return { intent: current, trade, settlement }
}

/** Approve a suggest-route intent for execution (copilot / advisor → execute). */
export function approveForExecution(intent: OrderIntent): OrderIntent {
  if (intent.route !== 'suggest') {
    throw new Error('only suggest-route intents can be approved')
  }
  if (intent.state !== 'created' && intent.state !== 'rejected') {
    throw new Error('only created/rejected suggest intents can be approved')
  }
  return {
    ...intent,
    route: 'execute',
    state: 'created',
    trace: [...intent.trace, 'user approved spend'],
  }
}

export function dismissIntent(intent: OrderIntent, reason = 'dismissed by user'): OrderIntent {
  if (intent.state === 'created') {
    return transitionIntent(intent, 'rejected', reason)
  }
  if (intent.state === 'submitting') {
    return transitionIntent(intent, 'rejected', reason)
  }
  // Already rejected — acknowledge / review without re-transitioning
  if (intent.state === 'rejected') {
    return { ...intent, trace: [...intent.trace, reason] }
  }
  throw new Error('cannot dismiss intent in current state')
}
