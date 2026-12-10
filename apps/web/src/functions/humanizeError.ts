function errorText(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object') {
    const o = err as { shortMessage?: string; details?: string; message?: string; code?: number }
    return o.shortMessage || o.details || o.message || (o.code != null ? `code ${o.code}` : '')
  }
  return String(err ?? '')
}

/** Map internal/API errors to short user-facing copy. */
export function humanizeError(err: unknown, fallback: string): string {
  const msg = errorText(err)
  const lower = msg.toLowerCase()
  if (!msg.trim()) return fallback
  if (/user rejected|user denied|rejected the request|denied request|4001/.test(lower)) {
    return 'Request cancelled in the wallet — try renew again when ready'
  }
  if (/insufficient.*(fund|gas|eth|balance)|gas required|exceeds balance/.test(lower)) {
    return 'Need a little ETH on Base for gas (USDC balance is not required to renew)'
  }
  if (/invalid wallet signature|signature expired|missing wallet auth/.test(lower)) {
    return 'Confirm the Broke-Agent access message in your wallet, then try again'
  }
  if (/auth|signature|401|403|resign/.test(lower)) {
    return 'Please confirm access in your wallet and try again'
  }
  if (/network|fetch|failed to fetch|timeout|502|503|504/.test(lower)) {
    return 'Network issue — check your connection and try again'
  }
  if (/spender|not configured/.test(lower)) {
    return 'This action isn’t available right now. Try again later.'
  }
  if (/not supported|sepolia|mainnet/.test(lower) && /spend|chain|base/.test(lower)) {
    return 'Spend limits need Base mainnet — switch network and try again'
  }
  if (/conflict|409|stale|updated elsewhere/.test(lower)) {
    return 'Your plan changed elsewhere — refresh and try again'
  }
  // Already user-facing messages we throw ourselves
  if (
    /connect|wallet|spend|limit|cash|shares|recommendation|watch list|allocation|plan/i.test(
      msg,
    )
  ) {
    return msg
  }
  // Prefer a short real wallet/SDK message over a opaque fallback.
  if (msg.length > 0 && msg.length < 160) return msg
  return fallback
}
