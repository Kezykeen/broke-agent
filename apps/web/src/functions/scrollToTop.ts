/** Id from a location hash, or an empty string when there is no target. */
export function hashTargetId(hash: string) {
  if (!hash || hash === '#') return ''
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return hash.slice(1)
  }
}

/** True when the hash points at an in-page section that should stay in view. */
export function hashKeepsPosition(hash: string, root?: ParentNode | null) {
  const id = hashTargetId(hash)
  if (!id || id === 'top') return false
  const target = document.getElementById(id)
  if (!target || target.hasAttribute('data-scroll-root')) return false
  if (root instanceof Element && !root.contains(target)) return false
  return true
}

/** Jump the window and every page scroller to the top before the page paints. */
export function scrollToTop() {
  window.scrollTo(0, 0)
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
  document.querySelectorAll<HTMLElement>('[data-scroll-root]').forEach((root) => {
    root.scrollTop = 0
  })
}

/** Move one page scroller to the top without animating the open. */
export function scrollElementToTop(element: HTMLElement) {
  element.scrollTop = 0
}

/** Smoothly return the current page scroller to the top. */
export function scrollPageToTop(behavior: ScrollBehavior = 'smooth') {
  const roots = document.querySelectorAll<HTMLElement>('[data-scroll-root]')
  if (roots.length === 0) {
    window.scrollTo({ top: 0, behavior })
    return
  }
  roots.forEach((root) => root.scrollTo({ top: 0, behavior }))
}
