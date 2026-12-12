import { useLayoutEffect, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { scrollBehavior } from '../functions/scrollBehavior'
import { hashTargetId, scrollElementToTop } from '../functions/scrollToTop'

/** Keep a page scroller at the top when it opens, and follow in-page anchors. */
export function usePageScroll(ref: RefObject<HTMLElement | null>) {
  const { pathname, hash, key } = useLocation()

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return

    const id = hashTargetId(hash)
    if (id === 'top') {
      root.scrollTo({ top: 0, behavior: scrollBehavior() })
      return
    }
    if (id) {
      const target = document.getElementById(id)
      if (target && target !== root && root.contains(target)) {
        target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
        return
      }
      if (target === root) return
    }

    scrollElementToTop(root)
  }, [pathname, hash, key, ref])
}
