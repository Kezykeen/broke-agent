import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { scrollBehavior } from '../../functions/scrollBehavior'
import { scrollPageToTop } from '../../functions/scrollToTop'

/** Appears after the current page has been scrolled, and returns it to the top. */
export function ScrollToTopButton() {
  const { pathname } = useLocation()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let root: HTMLElement | null = null

    const onScroll = () => {
      setVisible((root?.scrollTop ?? 0) > 320)
    }

    const bind = () => {
      const next = document.querySelector<HTMLElement>('[data-scroll-root]')
      if (next === root) {
        onScroll()
        return
      }
      root?.removeEventListener('scroll', onScroll)
      root = next
      root?.addEventListener('scroll', onScroll, { passive: true })
      onScroll()
    }

    bind()
    const observer = new MutationObserver(bind)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      root?.removeEventListener('scroll', onScroll)
    }
  }, [pathname])

  if (!visible) return null

  return (
    <button
      type="button"
      aria-label="Scroll to top"
      className="fixed bottom-5 right-5 z-40 grid size-10 place-items-center rounded-full border border-border bg-surface text-fg shadow-panel transition-colors hover:border-border-strong hover:bg-surface-raised"
      onClick={() => scrollPageToTop(scrollBehavior())}
    >
      <ArrowUp className="size-4" aria-hidden />
    </button>
  )
}
