import { useEffect, useRef, useState } from 'react'
import { computeMarqueeRepeats } from '../functions/marquee'

export function useMarqueeRepeats() {
  const viewportRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLUListElement>(null)
  const [repeats, setRepeats] = useState(6)

  useEffect(() => {
    function measure() {
      const viewport = viewportRef.current
      const unit = measureRef.current
      if (!viewport || !unit) return
      const unitWidth = unit.scrollWidth
      if (unitWidth <= 0) return
      setRepeats(computeMarqueeRepeats(viewport.clientWidth, unitWidth))
    }

    measure()
    const observer = new ResizeObserver(measure)
    if (viewportRef.current) observer.observe(viewportRef.current)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return { viewportRef, measureRef, repeats }
}
