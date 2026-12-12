import { MapPinOff } from 'lucide-react'
import { usePlanRegion } from '../../hooks/usePlanRegion'

/** Location-based restriction notice; renders nothing where plans are allowed. */
export function RegionNotice() {
  const region = usePlanRegion().data
  if (!region?.blocked) return null
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-[10px] border border-fg-warning/30 bg-fg-warning/5 px-4 py-3"
    >
      <MapPinOff className="mt-0.5 size-4 shrink-0 text-fg-warning" aria-hidden />
      <p className="text-sm text-fg">{region.message}</p>
    </div>
  )
}
