/** Map internal/API errors to short user-facing copy. */
export function humanizeError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? '')
  const lower = msg.toLowerCase()
  if (!msg.trim()) return fallback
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
  return fallback
}
