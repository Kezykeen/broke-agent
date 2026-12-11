/**
 * Shared allocation palette — vivid enough on dark surfaces for bars and
 * swatches. Percent labels should use text-fg; do not color body type with
 * these mixes (darker stops fail contrast on sunken cards).
 */
export const ALLOCATION_TONES = [
  'color-mix(in srgb, var(--brand) 78%, #b8ffe0)',
  'color-mix(in srgb, #4d8cff 72%, #d6e6ff)',
  'color-mix(in srgb, var(--fg-info) 70%, #c8f0ff)',
  'color-mix(in srgb, #2dd4bf 68%, #d5fff6)',
  'color-mix(in srgb, #7c9cff 70%, #e4eaff)',
] as const

export function allocationTone(index: number): string {
  return ALLOCATION_TONES[index % ALLOCATION_TONES.length]!
}
