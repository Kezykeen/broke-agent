import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

/** Shimmer block sized by className — use for in-app loading, not copy. */
export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  const labeled = Boolean(props['aria-label'] || props.role === 'status')
  return (
    <div
      aria-hidden={labeled ? undefined : true}
      className={cn('skeleton-shimmer rounded-[6px] bg-surface-sunken', className)}
      {...props}
    />
  )
}
