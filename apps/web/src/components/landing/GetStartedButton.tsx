import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccount } from 'wagmi'
import { ArrowRight } from 'lucide-react'
import { ConnectWalletModal } from '../shared/ConnectWalletModal'
import { Button } from '../ui/Button'
import { useConnectWalletModal } from '../../hooks/useConnectWalletModal'
import { cn } from '../../lib/cn'

type GetStartedButtonProps = {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  children?: ReactNode
}

/**
 * Landing CTA: if already connected → /app/overview; otherwise open wallet picker.
 */
export function GetStartedButton({
  className,
  size = 'sm',
  fullWidth = false,
  children,
}: GetStartedButtonProps) {
  const navigate = useNavigate()
  const { isConnected } = useAccount()
  const {
    open,
    openModal,
    close,
    options,
    connect,
    busy,
    pendingConnectorId,
    error,
  } = useConnectWalletModal()
  const [intent, setIntent] = useState(false)
  const navigated = useRef(false)

  useEffect(() => {
    if (!intent || !isConnected || navigated.current) return
    navigated.current = true
    navigate('/app/overview')
  }, [intent, isConnected, navigate])

  function onClick() {
    if (isConnected) {
      navigate('/app/overview')
      return
    }
    setIntent(true)
    navigated.current = false
    openModal()
  }

  return (
    <div className={cn(fullWidth && 'w-full')}>
      <Button
        size={size}
        className={cn('group', fullWidth && 'w-full', className)}
        disabled={busy && intent}
        onClick={onClick}
      >
        {busy && intent
          ? 'Connecting…'
          : (children ?? (
              <>
                Get started
                <ArrowRight
                  className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </>
            ))}
      </Button>

      <ConnectWalletModal
        open={open}
        onClose={close}
        options={options}
        busy={busy}
        pendingConnectorId={pendingConnectorId}
        error={error}
        onConnect={(connector) => connect({ connector })}
      />
    </div>
  )
}
