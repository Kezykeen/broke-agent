/**
 * Set one weight and redistribute the rest so the mix stays at 100.
 * Locked rows keep their value. Unlocked others share the remainder
 * in proportion to their current weights.
 */
export function rebalancePlanWeights(
  current: readonly number[],
  index: number,
  nextValue: number,
  locked: readonly boolean[] = [],
): number[] {
  const count = current.length
  if (count === 0) return []
  if (count === 1) return [100]

  const next = current.map((value) => Math.max(0, Math.round(value)))
  const lockedSum = next.reduce(
    (sum, value, i) => (i !== index && locked[i] ? sum + value : sum),
    0,
  )
  const ceiling = Math.max(0, 100 - lockedSum)
  const value = Math.max(0, Math.min(ceiling, Math.round(nextValue)))
  next[index] = value

  const others = next
    .map((_, i) => i)
    .filter((i) => i !== index && !locked[i])

  if (others.length === 0) {
    next[index] = ceiling
    return next
  }

  const budget = Math.max(0, 100 - lockedSum - value)
  const weights = others.map((i) => Math.max(0, current[i] ?? 0))
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0)

  let assigned = 0
  others.forEach((i, k) => {
    const share =
      weightSum > 0
        ? Math.floor((budget * (weights[k] ?? 0)) / weightSum)
        : Math.floor(budget / others.length)
    next[i] = share
    assigned += share
  })

  let remain = budget - assigned
  const order = [...others].sort((a, b) => (next[b] ?? 0) - (next[a] ?? 0))
  let cursor = 0
  while (remain > 0 && order.length > 0) {
    const i = order[cursor % order.length]!
    next[i] = (next[i] ?? 0) + 1
    remain -= 1
    cursor += 1
  }

  return next
}
