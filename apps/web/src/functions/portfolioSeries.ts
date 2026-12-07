/**
 * Scale a Yahoo equal-weight index (ends at 100) to book NAV ($k).
 * Returns [] when there is no live series — never invents a path.
 * Kept in apps/web so the client never imports Node-only marketdata (edgar/process).
 */
export function scaleIndexToBookNav(
  series: { month: string; value: number }[],
  navUsdc: number,
): { month: string; value: number }[] {
  if (series.length === 0 || !(navUsdc > 0)) return series
  const last = series.at(-1)?.value ?? 100
  if (!(last > 0)) return series
  const targetK = navUsdc / 1000
  return series.map((p) => ({
    month: p.month,
    value: Math.round((p.value / last) * targetK * 10) / 10,
  }))
}

export function portfolioSeriesForBook(
  yahooIndex: { month: string; value: number }[],
  bookUsdc: number,
): { month: string; value: number }[] {
  if (!yahooIndex.length) return []
  if (!(bookUsdc > 0)) return yahooIndex
  return scaleIndexToBookNav(yahooIndex, bookUsdc)
}
