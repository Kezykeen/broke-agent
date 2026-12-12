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

/** Why a trade failed, in plain words, from the raw error in its trace. */
export function failureReason(raw: string): string {
  const text = raw.toLowerCase()
  if (/refunded to your wallet/.test(text))
    return "The swap didn't go through, so your USDC was sent back to your wallet."
  if (/refund failed/.test(text))
    return "The swap didn't go through and your USDC is held by the app. It will be returned to you; no action needed."
  if (/gas required exceeds allowance|insufficient funds for gas/.test(text))
    return "The app's fee wallet is out of ETH on Base, so the trade wasn't sent. Nothing was spent."
  if (/spend permission|permission (is )?(not|in)valid|expired|revoked/.test(text))
    return 'Your spend limit is missing, expired or used up. Renew it in Wallet, then try again.'
  if (/exceeds allowance|allowance/.test(text))
    return 'This trade is more than what is left on your spend limit.'
  if (/transfer amount exceeds balance|insufficient balance/.test(text))
    return "Your wallet doesn't have enough USDC on Base for this trade."
  if (/slippage|too little received|price/.test(text))
    return 'The price moved too much during the swap, so it was cancelled. Nothing was spent.'
  if (/execution reverted/.test(text))
    return 'The network rejected the transfer, so nothing was spent. Try again in a minute.'
  if (/timeout|timed out|fetch failed|network/.test(text))
    return "We couldn't reach the Base network. Try again in a minute."
  const first = raw.split('\n')[0] ?? raw
  return first.length > 160 ? `${first.slice(0, 160)}…` : first
}

/** Latest status line without developer jargon. */
export function intentStatusDetail(intent: OrderIntent): string {
  const failure = intentFailure(intent)
  if (failure) return failure.message
  if (intent.state === 'failed') {
    // Older failures carry only the raw error text, without an error code.
    const err = [...intent.trace].reverse().find((t) => /error|revert|fail|exceed|insufficient|timeout|denied/i.test(t))
    return err ? failureReason(err) : 'The trade could not be completed. Nothing was spent.'
  }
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
