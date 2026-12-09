import { Logo } from '../brand/Logo'

const STATUS_LINES = [
  'Syncing wallet plan',
  'Loading live markets',
  'Checking spend limits',
] as const

/** Full-viewport Suspense / boot loader — matches app dark + brand language. */
export function AppLoader() {
  return (
    <div
      className="app-loader relative grid min-h-dvh place-items-center overflow-hidden bg-bg text-fg"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading Broke-Agent"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="app-loader-grid absolute inset-0 grid-signal opacity-[0.22]" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 50% 40% at 50% 42%, color-mix(in srgb, var(--brand) 10%, transparent), transparent 70%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 45% 35% at 72% 28%, color-mix(in srgb, #0052ff 12%, transparent), transparent 68%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 90% 80% at 50% 50%, transparent 35%, color-mix(in srgb, var(--bg) 70%, transparent) 100%)',
          }}
        />
        <div className="app-loader-scan absolute inset-x-0 h-24 opacity-40" />
      </div>

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center px-6">
        <div className="app-loader-mark relative mb-8 grid size-20 place-items-center">
          <span
            aria-hidden
            className="app-loader-ring absolute inset-0 rounded-[18px]"
          />
          <span
            aria-hidden
            className="app-loader-ring-delayed absolute -inset-2 rounded-[22px]"
          />
          <span className="relative grid size-16 place-items-center overflow-hidden rounded-[14px] border border-brand/45 bg-brand-softest shadow-glow">
            <span className="absolute inset-x-0 top-0 h-px bg-brand/80" />
            <span className="absolute inset-0 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--brand)_18%,transparent),transparent_55%)]" />
            <span className="relative font-mono text-2xl font-semibold tracking-tighter text-brand">
              B/
            </span>
          </span>
        </div>

        <Logo className="app-loader-brand text-lg" />

        <p className="app-loader-copy mt-3 text-center text-sm text-fg-soft">
          Preparing your desk
        </p>

        <div className="app-loader-bar mt-8 h-[2px] w-full max-w-[220px] overflow-hidden rounded-full bg-border">
          <span className="app-loader-bar-fill block h-full w-1/3 rounded-full bg-brand" />
        </div>

        <ul className="app-loader-status mt-6 w-full space-y-2" aria-hidden>
          {STATUS_LINES.map((line, i) => (
            <li
              key={line}
              className="app-loader-status-line flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-wider text-fg-disabled"
              style={{ animationDelay: `${0.35 + i * 0.55}s` }}
            >
              <span className="size-1 rounded-full bg-brand/70" />
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
