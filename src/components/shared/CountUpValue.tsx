import { formatCount } from '../../functions/formatCount'
import { useCountUp } from '../../hooks/useCountUp'

export function CountUpValue({
  target,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 1400,
}: {
  target: number
  decimals?: number
  prefix?: string
  suffix?: string
  duration?: number
}) {
  const { ref, display } = useCountUp(target, duration)

  return <span ref={ref}>{formatCount(display, decimals, prefix, suffix)}</span>
}
