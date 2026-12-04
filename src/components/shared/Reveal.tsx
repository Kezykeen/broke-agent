import type { CSSProperties, ElementType, ReactNode } from 'react'
import { useInView } from '../../hooks/useInView'
import { cn } from '../../lib/cn'

type RevealProps = {
  as?: ElementType
  children: ReactNode
  className?: string
  delay?: number
  variant?: 'up' | 'fade' | 'left'
}

export function Reveal({
  as: Comp = 'div',
  children,
  className,
  delay = 0,
  variant = 'up',
}: RevealProps) {
  const { ref, inView } = useInView()

  return (
    <Comp
      ref={ref}
      className={cn(
        'reveal',
        variant === 'fade' && 'reveal-fade',
        variant === 'left' && 'reveal-left',
        inView && 'is-revealed',
        className,
      )}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </Comp>
  )
}
