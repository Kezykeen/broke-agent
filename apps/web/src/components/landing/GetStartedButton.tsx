import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccount, useConnect } from 'wagmi'
import { ArrowRight } from 'lucide-react'
import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'

type GetStartedButtonProps = {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
  children?: ReactNode
}

/**
 * Landing CTA: if already connected → /app/overview; otherwise connect Base then enter app.
 */
export function GetStartedButton({
  className,
  size = 'sm',
  fullWidth = false,
  children,
}: GetStartedButtonProps) {
  const navigate = useNavigate()
  const { isConnected, isConnecting } = useAccount()
  const { connect, connectors, isPending, error } = useConnect()
  const [intent, setIntent] = useState(false)
  const connector = connectors[0]
  const busy = isConnecting || isPending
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
    if (connector) connect({ connector })
  }

  return (
    <div className={cn(fullWidth && 'w-full')}>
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
                Get started
                <ArrowRight
                  className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </>
            ))}
      </Button>
      {intent && error && (
        <p className="mt-2 font-mono text-[11px] text-danger">{error.message}</p>
      )}
    </div>
  )
}
