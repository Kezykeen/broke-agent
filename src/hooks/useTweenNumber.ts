import { useEffect, useRef, useState } from 'react'
import { easeOutCubic } from '../functions/easeOutCubic'

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Tween a number whenever `target` changes (e.g. pricing toggle). */
export function useTweenNumber(target: number, duration = 420) {
  const [display, setDisplay] = useState(target)
  const current = useRef(target)

  useEffect(() => {
    if (prefersReducedMotion()) {
      current.current = target
      setDisplay(target)
      return
    }

    const from = current.current
    if (from === target) return

    const start = performance.now()
    let frame = 0

    function tick(now: number) {
      const t = Math.min(1, (now - start) / duration)
      const value = from + (target - from) * easeOutCubic(t)
      current.current = value
      setDisplay(value)
      if (t < 1) frame = requestAnimationFrame(tick)
      else {
        current.current = target
        setDisplay(target)
      }
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return display
}
