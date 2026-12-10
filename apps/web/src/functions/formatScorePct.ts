/** Display a 0–1 score as a whole-number percent. */
export function formatScorePct(v: number): string {
  if (!Number.isFinite(v)) return '—'
  return `${Math.round(v * 100)}`
}

export function scoreBarTone(v: number): string {
  if (v >= 0.7) return 'bg-brand'
  if (v >= 0.45) return 'bg-[#6ea8ff]'
  return 'bg-fg-danger/70'
}

export function directionLabel(direction: 1 | -1 | 0): string {
  if (direction > 0) return 'Bullish'
  if (direction < 0) return 'Bearish'
  return 'Neutral'
}
