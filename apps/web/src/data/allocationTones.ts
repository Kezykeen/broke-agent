/**
 * Shared allocation palette — brand green + Base/info blues, darkened so
 * Wallet plan and Settings mix read as one system (not neon spam).
 */
export const ALLOCATION_TONES = [
  'color-mix(in srgb, var(--brand) 46%, #06110d)',
  'color-mix(in srgb, #0052ff 52%, #060a14)',
  'color-mix(in srgb, var(--fg-info) 42%, #081018)',
  'color-mix(in srgb, var(--brand) 28%, #0a1412)',
  'color-mix(in srgb, #003ec9 48%, #070b12)',
] as const

export function allocationTone(index: number): string {
  return ALLOCATION_TONES[index % ALLOCATION_TONES.length]!
}
