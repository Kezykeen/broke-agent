import { Button } from '../ui/Button'

/** Empty holdings: a simple stack of blank share plates, then the next step. */
export function PortfolioHoldingsEmpty({ onOpenApprovals }: { onOpenApprovals: () => void }) {
  return (
    <div className="relative overflow-hidden rounded-[14px] border border-border bg-surface-sunken/50 px-5 py-12 text-center sm:px-8">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 50% 0%, color-mix(in srgb, var(--brand) 16%, transparent), transparent 70%)',
        }}
        aria-hidden
      />
      <div className="relative mx-auto flex max-w-sm flex-col items-center">
        <div className="relative mb-6 h-[88px] w-[148px]" aria-hidden>
          <span className="absolute left-3 top-0 h-14 w-[124px] rounded-[12px] border border-border bg-surface/80" />
          <span className="absolute left-1.5 top-3 h-14 w-[132px] rounded-[12px] border border-border-strong bg-surface-raised" />
          <span className="absolute left-0 top-6 flex h-14 w-[140px] items-center gap-3 rounded-[12px] border border-brand/30 bg-surface px-3 shadow-[0_12px_30px_-18px_color-mix(in_srgb,var(--brand)_55%,transparent)]">
            <span className="grid size-8 place-items-center rounded-[8px] border border-brand/25 bg-brand-soft font-mono text-[10px] text-brand">
              —
            </span>
            <span className="flex flex-1 flex-col gap-1.5">
              <span className="h-1.5 w-16 rounded-full bg-fg/15" />
              <span className="h-1.5 w-10 rounded-full bg-fg/10" />
            </span>
          </span>
        </div>
        <h3 className="text-lg font-semibold tracking-tight text-fg">No stocks yet</h3>
        <p className="mt-2 text-sm leading-relaxed text-fg-soft">
          Shares appear here after a trade completes. They stay in your own wallet.
        </p>
        <Button className="mt-5" size="sm" variant="secondary" onClick={onOpenApprovals}>
          Open Approvals
        </Button>
      </div>
    </div>
  )
}
