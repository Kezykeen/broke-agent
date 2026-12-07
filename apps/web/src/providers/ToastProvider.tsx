import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { ToastViewport, type ToastItem, type ToastTone } from '../components/ui/Toast'

type ToastInput = {
  title?: string
  description: string
  tone?: ToastTone
  durationMs?: number
}

type ToastContextValue = {
  push: (input: ToastInput) => string
  success: (description: string, title?: string) => string
  error: (description: string, title?: string) => string
  info: (description: string, title?: string) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

let toastSeq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback(
    (input: ToastInput) => {
      const id = `toast_${Date.now().toString(36)}_${++toastSeq}`
      const tone = input.tone ?? 'info'
      const durationMs =
        input.durationMs ?? (tone === 'danger' ? 6_500 : 4_200)
      const item: ToastItem = {
        id,
        tone,
        title: input.title,
        description: input.description,
        durationMs,
      }
      setToasts((prev) => [item, ...prev].slice(0, 4))
      window.setTimeout(() => dismiss(id), durationMs)
      return id
    },
    [dismiss],
  )

  const value = useMemo<ToastContextValue>(
    () => ({
      push,
      dismiss,
      success: (description, title = 'Done') =>
        push({ tone: 'success', title, description }),
      error: (description, title = 'Something went wrong') =>
        push({ tone: 'danger', title, description }),
      info: (description, title) =>
        push({ tone: 'info', title, description }),
    }),
    [push, dismiss],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
