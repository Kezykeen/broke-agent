/** Layered but quiet: grid, soft brand wash, Base stage light, edge vignette. */
export function HeroAtmosphere() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="hero-grid absolute inset-0 grid-signal opacity-[0.2]" />

      {/* Brand presence — top-left, kept low */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 45% at 12% 8%, color-mix(in srgb, #3dff9a 8%, transparent), transparent 62%)',
        }}
      />

      {/* Base stage — sits behind the hero preview column, not a full-bleed wash */}
      <div
        className="absolute right-0 top-10 h-[70%] w-[55%] max-w-[640px]"
        style={{
          background:
            'radial-gradient(ellipse 70% 60% at 70% 35%, color-mix(in srgb, #0052ff 12%, transparent), transparent 72%)',
        }}
      />

      {/* Soft edge falloff so the field feels dimensional, not flat */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 80% at 50% 45%, transparent 40%, color-mix(in srgb, var(--bg) 55%, transparent) 100%)',
        }}
      />
    </div>
  )
}
