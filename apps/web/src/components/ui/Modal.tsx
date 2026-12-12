import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Button } from './Button'

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  className,
  dismissible = true,
  size = 'md',
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  className?: string
  size?: 'md' | 'lg' | 'xl'
  /** When false, Escape / backdrop / X do not close (e.g. while submitting). */
  dismissible?: boolean
}) {
  const titleId = useId()
  const descId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  onCloseRef.current = onClose
  dismissibleRef.current = dismissible

  // Focus the panel only when the dialog opens. Re-running on onClose/dismissible
  // changes steals focus from inputs/buttons and scrolls the body back to top.
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissibleRef.current) onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = original
      prev?.focus?.({ preventScroll: true })
    }
  }, [open])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        disabled={!dismissible}
        onClick={() => {
          if (dismissible) onClose()
        }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex w-full flex-col overflow-hidden rounded-[12px] border border-border bg-surface shadow-panel outline-none',
          size === 'xl' && 'max-h-[min(94vh,920px)] max-w-4xl',
          size === 'lg' && 'max-h-[min(94vh,860px)] max-w-3xl',
          size === 'md' && 'max-h-[min(92vh,720px)] max-w-lg',
          className,
        )}
      >
        <div className="flex items-start gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="font-mono text-base font-semibold tracking-tight text-fg"
            >
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-fg-soft">
                {description}
              </p>
            ) : null}
          </div>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Close"
            disabled={!dismissible}
            onClick={onClose}
            className="shrink-0"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
