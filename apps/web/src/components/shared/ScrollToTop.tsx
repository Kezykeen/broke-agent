import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { hashKeepsPosition, scrollElementToTop, scrollToTop } from '../../functions/scrollToTop'

/** Opens every route at the top, including pages whose scroller mounts after load. */
export function ScrollToTop() {
  const { pathname, hash, key } = useLocation()

  useLayoutEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

    const placed = new WeakSet<HTMLElement>()

    const place = (root: HTMLElement) => {
      if (placed.has(root)) return
      placed.add(root)
      if (hashKeepsPosition(hash, root)) return
      scrollElementToTop(root)
    }

    const openAtTop = () => {
      if (!hashKeepsPosition(hash)) scrollToTop()
      document.querySelectorAll<HTMLElement>('[data-scroll-root]').forEach(place)
    }

    openAtTop()
    const frame = requestAnimationFrame(openAtTop)
    const observer = new MutationObserver(() => {
      document.querySelectorAll<HTMLElement>('[data-scroll-root]').forEach(place)
    })
    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [pathname, hash, key])

  return null
}
