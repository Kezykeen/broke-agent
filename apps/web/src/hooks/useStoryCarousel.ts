import { useCallback, useEffect, useRef, useState } from 'react'

export const STORY_INTERVAL_MS = 7000

export function useStoryCarousel(count: number) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const regionRef = useRef<HTMLDivElement>(null)

  const goTo = useCallback(
    (next: number) => {
      setIndex((next + count) % count)
    },
    [count],
  )

  const goPrev = useCallback(() => goTo(index - 1), [goTo, index])
  const goNext = useCallback(() => goTo(index + 1), [goTo, index])

  useEffect(() => {
    if (paused) return
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % count)
    }, STORY_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [paused, count])

  useEffect(() => {
    const node = regionRef.current
    if (!node) return

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setIndex((i) => (i - 1 + count) % count)
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setIndex((i) => (i + 1) % count)
      }
    }

    node.addEventListener('keydown', onKeyDown)
    return () => node.removeEventListener('keydown', onKeyDown)
  }, [count])

  return { index, paused, setPaused, goTo, goPrev, goNext, regionRef }
}
