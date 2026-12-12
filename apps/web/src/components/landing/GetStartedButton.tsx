import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccount, useConnect } from 'wagmi'
import { ArrowRight } from 'lucide-react'
import { Button } from '../ui/Button'
import { humanizeError } from '../../functions/humanizeError'
import { cn } from '../../lib/cn'
import { useToast } from '../../providers/ToastProvider'
import { markWalletLoginIntent } from '../../lib/walletAuth'

type GetStartedButtonProps = {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  children?: ReactNode
}

/**
 * Landing CTA: if already connected → /app/overview; otherwise connect then enter app.
 */
export function GetStartedButton({
  className,
  size = 'sm',
  fullWidth = false,
  children,
}: GetStartedButtonProps) {
  const navigate = useNavigate()
  const toast = useToast()
  const { isConnected, isConnecting } = useAccount()
  const { connect, connectors, isPending, error, reset } = useConnect()
  const [intent, setIntent] = useState(false)
  const connector = connectors[0]
  const busy = isConnecting || isPending
  const navigated = useRef(false)
  const toastedError = useRef<string | null>(null)

  useEffect(() => {
    if (!intent || !isConnected || navigated.current) return
    navigated.current = true
    navigate('/app/overview')
  }, [intent, isConnected, navigate])

  useEffect(() => {
    if (!intent || !error) return
    const key = error.message
    if (toastedError.current === key) return
    toastedError.current = key
    toast.error(
      humanizeError(error, 'Could not connect wallet'),
      'Wallet',
    )
    reset()
  }, [intent, error, toast, reset])

  function onClick() {
    if (isConnected) {
      navigate('/app/overview')
      return
    }
    setIntent(true)
    navigated.current = false
    toastedError.current = null
    reset()
    if (connector) {
      markWalletLoginIntent()
      connect({ connector })
    }
  }

  return (
    <Button
      size={size}
      className={cn('group', fullWidth && 'w-full', className)}
      disabled={!connector || busy}
      onClick={onClick}
    >
      {busy && intent
        ? 'Connecting…'
        : (children ?? (
            <>
              {isConnected ? 'Dashboard' : 'Get started'}
              <ArrowRight
                className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden
              />
            </>
          ))}
    </Button>
  )
}
