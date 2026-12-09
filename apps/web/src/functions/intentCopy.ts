import type { OrderIntent } from '@broke-agent/contracts'

/** Strip internal prefixes from intent trace lines for display. */
export function intentReason(intent: OrderIntent): string {
  const raw = intent.trace[0] ?? ''
  return raw.replace(/^created:\s*/i, '').trim() || 'Recommendation ready for review'
}

/** Latest status line without developer jargon. */
export function intentStatusDetail(intent: OrderIntent): string {
  const raw = (intent.trace.at(-1) ?? '').trim()
  if (!raw) return intentStatusLabel(intent.state)
  if (/^created:/i.test(raw)) return raw.replace(/^created:\s*/i, '')
  if (/user approved spend/i.test(raw)) return 'You approved this trade'
  if (/book fill|book_/i.test(raw)) return 'Recorded in your book'
  if (/on-chain|0x/i.test(raw)) return 'Completed on Base'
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
