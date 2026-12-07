import { Info } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Tooltip } from '../ui/Tooltip'
import type { SpendLockReason } from '../../functions/spendLockReason'
import { cn } from '../../lib/cn'

export function SpendStatusBadge({
  spend,
  className,
  tone,
}: {
  spend: SpendLockReason
  className?: string
  tone?: 'warning' | 'danger' | 'success'
}) {
  const badgeTone = tone ?? (spend.locked ? 'warning' : 'success')

  return (
    <Tooltip content={spend.detail} side="bottom" align="end">
      <Badge
        tone={badgeTone}
        className={cn(
          'inline-flex cursor-default items-center gap-1 normal-case tracking-normal',
          className,
        )}
      >
        <span>{spend.label}</span>
        <Info className="size-3 opacity-80" aria-hidden />
        <span className="sr-only">{spend.detail}</span>
      </Badge>
    </Tooltip>
  )
}
