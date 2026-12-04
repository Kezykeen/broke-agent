import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'chain'

const toneClass: Record<BadgeTone, string> = {
  neutral: 'bg-neutral-tertiary text-fg-soft border-border',
  brand: 'bg-brand-soft text-brand border-brand/25',
  success: 'bg-success-soft text-fg-success border-success/25',
  warning: 'bg-warning-soft text-fg-warning border-warning/25',
  danger: 'bg-danger-soft text-fg-danger border-danger/25',
  info: 'bg-info-soft text-fg-info border-info/25',
  chain: 'bg-chain-soft text-[#6ea8ff] border-chain/30',
}

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone
}

export function Badge({ className, tone = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium tracking-wide uppercase',
        toneClass[tone],
        className,
      )}
      {...props}
    />
  )
}
