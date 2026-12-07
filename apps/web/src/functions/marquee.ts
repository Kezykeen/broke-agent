/** Enough copies that ONE track always exceeds the viewport (plus buffer). */
export function computeMarqueeRepeats(viewportWidth: number, unitWidth: number): number {
  const needed = Math.ceil(viewportWidth / unitWidth) + 2
  return Math.max(4, needed)
}

export function marqueeDurationSeconds(repeats: number): number {
  return Math.max(140, repeats * 42)
}
