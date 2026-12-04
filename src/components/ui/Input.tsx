import type { InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type InputProps = InputHTMLAttributes<HTMLInputElement>

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-[8px] border border-border bg-surface-sunken px-3 text-sm text-fg',
        'placeholder:text-fg-disabled',
        'transition-[border-color,box-shadow,background] duration-150',
        'hover:border-border-strong focus:border-border-focus focus:outline-none focus:shadow-signal',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}
