import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner and disables the control while true. */
  loading?: boolean
  children?: ReactNode
}

const variantClass: Record<ButtonVariant, string> = {
  primary:
    'bg-brand text-on-brand shadow-signal hover:bg-brand-strong active:translate-y-px',
  secondary:
    'bg-surface-raised text-fg border border-border hover:border-border-strong hover:bg-neutral-tertiary active:translate-y-px',
  ghost: 'bg-transparent text-fg-soft hover:bg-neutral-secondary-medium hover:text-fg',
  outline:
    'bg-transparent text-fg border border-border hover:border-border-strong hover:bg-neutral-secondary-soft active:translate-y-px',
  danger:
    'bg-danger text-on-danger hover:opacity-90 active:translate-y-px',
}

const sizeClass: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5 rounded-[6px]',
  md: 'h-10 px-4 text-sm gap-2 rounded-[8px]',
  lg: 'h-12 px-5 text-[15px] gap-2 rounded-[8px]',
}

const spinnerClass: Record<ButtonSize, string> = {
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-4',
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled,
  loading = false,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'group/button inline-flex cursor-pointer items-center justify-center font-medium tracking-tight transition-[background,color,box-shadow,transform,opacity,border-color] duration-150 ease-out',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40',
        variantClass[variant],
        sizeClass[size],
        className,
      )}
      {...props}
    >
      {loading ? (
        <Loader2
          className={cn(spinnerClass[size], 'shrink-0 animate-spin')}
          aria-hidden
        />
      ) : null}
      {children}
    </button>
  )
}
