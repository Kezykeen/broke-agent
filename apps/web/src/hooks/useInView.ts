import { useCallback, useEffect, useState } from 'react'

type UseInViewOptions = {
  once?: boolean
  threshold?: number
  rootMargin?: string
}

export function useInView({
  once = true,
  threshold = 0.16,
  rootMargin = '0px 0px -6% 0px',
}: UseInViewOptions = {}) {
  const [node, setNode] = useState<Element | null>(null)
  const [inView, setInView] = useState(false)

  const ref = useCallback((el: Element | null) => {
    setNode(el)
  }, [])

  useEffect(() => {
    if (!node) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      setInView(true)
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        setInView(true)
        if (once) observer.disconnect()
      },
      { threshold, rootMargin },
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [node, once, threshold, rootMargin])

  return { ref, inView }
}
