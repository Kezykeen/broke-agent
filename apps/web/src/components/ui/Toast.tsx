import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { cn } from '../../lib/cn'

export type ToastTone = 'success' | 'danger' | 'info' | 'warning'

export type ToastItem = {
  id: string
  tone: ToastTone
  title?: string
  description: string
  durationMs: number
}

const toneClass: Record<ToastTone, string> = {
  success: 'border-brand/30 bg-success-soft/40 text-fg',
  danger: 'border-danger/35 bg-danger-soft/35 text-fg',
  info: 'border-border-strong bg-surface-overlay text-fg',
  warning: 'border-warning/35 bg-warning-soft/35 text-fg',
}

const titleTone: Record<ToastTone, string> = {
  success: 'text-fg-success',
  danger: 'text-fg-danger',
  info: 'text-fg-info',
  warning: 'text-fg-warning',
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  const cls = cn('size-4 shrink-0', titleTone[tone])
  if (tone === 'success') return <CheckCircle2 className={cls} aria-hidden />
  if (tone === 'danger') return <CircleAlert className={cls} aria-hidden />
  return <Info className={cls} aria-hidden />
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
}) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-end gap-2 p-4 sm:p-5"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'danger' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto w-full max-w-[min(100%,380px)] animate-toast-in overflow-hidden rounded-[8px] border shadow-panel backdrop-blur-md',
            toneClass[toast.tone],
          )}
        >
          <div className="flex items-start gap-3 px-3.5 py-3">
            <ToneIcon tone={toast.tone} />
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p
                  className={cn(
                    'font-mono text-[11px] font-medium uppercase tracking-wider',
                    titleTone[toast.tone],
                  )}
                >
                  {toast.title}
                </p>
              )}
              <p className="mt-0.5 text-sm leading-snug text-fg">{toast.description}</p>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              className="rounded-[6px] p-1 text-fg-soft transition-colors hover:bg-neutral-secondary-medium hover:text-fg"
              onClick={() => onDismiss(toast.id)}
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div
            className="h-0.5 origin-left bg-current/25 animate-toast-progress"
            style={{ animationDuration: `${toast.durationMs}ms` }}
            aria-hidden
          />
        </div>
      ))}
    </div>
  )
}
