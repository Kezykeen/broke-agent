import { formatCount } from '../../functions/formatCount'
import { useCountUp } from '../../hooks/useCountUp'

export function CountUpValue({
  target,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 1400,
  startDelay = 0,
}: {
  target: number
  decimals?: number
  prefix?: string
  suffix?: string
  duration?: number
  /** Wait this long after entering view before counting (e.g. after card reveal). */
  startDelay?: number
}) {
  const { ref, display } = useCountUp(target, duration, startDelay)

  return <span ref={ref}>{formatCount(display, decimals, prefix, suffix)}</span>
}
