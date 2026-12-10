import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

type TooltipProps = {
  content: string
  children: ReactNode
  className?: string
  /** Prefer showing above the trigger when space is tight in headers */
  side?: 'top' | 'bottom'
  /** Keep the panel inside the viewport near the right edge */
  align?: 'center' | 'start' | 'end'
}

export function Tooltip({
  content,
  children,
  className,
  side = 'bottom',
  align = 'center',
}: TooltipProps) {
  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 w-max max-w-[min(240px,calc(100vw-2rem))]',
          'rounded-[8px] border border-border bg-surface-overlay px-2.5 py-1.5',
          'font-mono text-[11px] leading-snug text-fg shadow-panel',
          'opacity-0 transition-opacity duration-150',
          'group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100',
          side === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2',
          align === 'end'
            ? 'right-0'
            : align === 'start'
              ? 'left-0'
              : 'left-1/2 -translate-x-1/2',
        )}
      >
        {content}
      </span>
    </span>
  )
}
