import { errorFromTrace, type OrderIntent, type TradeErrorBody } from '@broke-agent/contracts'

/** Trace lines written for machines (error codes, transaction hashes), not people. */
const MACHINE_LINE = /^(error:|tx:)/

/** Why a failed trade failed, with its next step; null when it didn't fail with a code. */
export function intentFailure(intent: OrderIntent): TradeErrorBody | null {
  if (intent.state !== 'failed') return null
  return errorFromTrace(intent.trace)
}

/** The swap's Base transaction hash, when the trade landed one. */
export function intentSwapTx(intent: OrderIntent): string | null {
  const line = intent.trace.find((t) => t.startsWith('tx:swap '))
  return line ? line.slice('tx:swap '.length).trim() : null
}

/** Strip internal prefixes from intent trace lines for display. */
export function intentReason(intent: OrderIntent): string {
  if (intent.reason?.trim()) return intent.reason.trim()
  const raw = intent.trace[0] ?? ''
  return raw.replace(/^created:\s*/i, '').trim() || 'Recommendation ready for review'
}

/** Latest status line without developer jargon. */
export function intentStatusDetail(intent: OrderIntent): string {
  const failure = intentFailure(intent)
  if (failure) return failure.message
  const raw = ([...intent.trace].reverse().find((t) => !MACHINE_LINE.test(t)) ?? '').trim()
  if (!raw) return intentStatusLabel(intent.state)
  if (/^created:/i.test(raw)) return raw.replace(/^created:\s*/i, '')
  if (/user approved spend/i.test(raw)) return 'You approved this trade'
  if (/book fill|book_/i.test(raw)) return 'Recorded in your book'
  if (/on-chain|0x|settled on base/i.test(raw)) return 'Completed on Base'
  if (/reject|fail/i.test(raw)) return raw
  return raw
}

export function intentStatusLabel(state: OrderIntent['state']): string {
  switch (state) {
    case 'created':
      return 'Needs approval'
    case 'submitting':
      return 'Submitting'
    case 'submitted':
      return 'Submitted'
    case 'confirmed':
      return 'Completed'
    case 'rejected':
      return 'Rejected'
    case 'failed':
      return 'Failed'
    case 'expired':
      return 'Expired'
    default:
      return state
  }
}
