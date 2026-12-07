export function formatCount(
  value: number,
  decimals: number,
  prefix = '',
  suffix = '',
): string {
  return `${prefix}${value.toFixed(decimals)}${suffix}`
}
