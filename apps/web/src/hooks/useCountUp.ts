import { useEffect, useRef, useState } from 'react'
import { easeOutCubic } from '../functions/easeOutCubic'

export function useCountUp(
  target: number,
  duration = 1400,
  startDelay = 0,
) {
  const ref = useRef<HTMLSpanElement>(null)
  const [display, setDisplay] = useState(0)
  const started = useRef(false)
  const displayRef = useRef(0)

  useEffect(() => {
    displayRef.current = display
  }, [display])

  useEffect(() => {
    const node = ref.current
    if (!node) return

    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    if (reduceMotion) {
      setDisplay(target)
      return
    }

    let delayTimer = 0
    let frame = 0

    const animateFrom = (from: number) => {
      const start = performance.now()
      const delta = target - from
      function tick(now: number) {
        const t = Math.min(1, (now - start) / duration)
        const eased = easeOutCubic(t)
        setDisplay(from + delta * eased)
        if (t < 1) frame = requestAnimationFrame(tick)
        else setDisplay(target)
      }
      frame = requestAnimationFrame(tick)
    }

    // Already visible once — retarget without waiting on IntersectionObserver.
    if (started.current) {
      animateFrom(displayRef.current)
      return () => {
        cancelAnimationFrame(frame)
      }
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || started.current) return
        started.current = true
        observer.disconnect()

        const run = () => animateFrom(0)

        if (startDelay > 0) {
          delayTimer = window.setTimeout(run, startDelay)
        } else {
          run()
        }
      },
      { threshold: 0.35 },
    )

    observer.observe(node)
    return () => {
      observer.disconnect()
      window.clearTimeout(delayTimer)
      cancelAnimationFrame(frame)
    }
  }, [target, duration, startDelay])

  return { ref, display }
}
