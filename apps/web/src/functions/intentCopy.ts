import type { OrderIntent } from '@broke-agent/contracts'

/** Strip internal prefixes from intent trace lines for display. */
export function intentReason(intent: OrderIntent): string {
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
  if (intent.state === 'failed') {
    const err = [...intent.trace].reverse().find((t) => /error|revert|fail|exceed|insufficient|timeout|denied/i.test(t))
    return err ? failureReason(err) : 'The trade could not be completed. Nothing was spent.'
  }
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
