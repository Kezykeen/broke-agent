import { cn } from '../../lib/cn'

type LogoProps = {
  className?: string
  markOnly?: boolean
  inverted?: boolean
}

export function Logo({ className, markOnly = false, inverted = false }: LogoProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight',
        inverted ? 'text-fg' : 'text-fg',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'relative grid size-7 place-items-center overflow-hidden rounded-[6px] border border-brand/40 bg-brand-softest',
        )}
      >
        <span className="absolute inset-x-0 top-0 h-px bg-brand/70" />
        <span className="font-mono text-[11px] font-semibold tracking-tighter text-brand">B/</span>
      </span>
      {!markOnly && (
        <span className="leading-none">
          <span className="tracking-tight">Broke</span>
          <span className="text-fg-soft">-</span>
          <span className="tracking-tight">Agent</span>
        </span>
      )}
    </span>
  )
}
