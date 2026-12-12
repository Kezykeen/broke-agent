import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

export type SelectOption = {
  value: string
  label: string
}

type SelectProps = {
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
  id?: string
}

export function Select({
  value,
  options,
  onChange,
  placeholder = 'Select',
  disabled = false,
  className,
  'aria-label': ariaLabel,
  id,
}: SelectProps) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()

  const selected = options.find((o) => o.value === value)
  const selectedIndex = options.findIndex((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    queueMicrotask(() => listRef.current?.focus())

    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open, selectedIndex])

  useEffect(() => {
    if (!open || activeIndex < 0) return
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    )
    el?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  function choose(next: string) {
    onChange(next)
    setOpen(false)
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setOpen(true)
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(options.length - 1, Math.max(0, i) + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(0, (i < 0 ? 0 : i) - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const opt = options[activeIndex]
      if (opt) choose(opt.value)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-border bg-surface-sunken px-3 text-left text-sm text-fg',
          'transition-[border-color,box-shadow,background] duration-150',
          'hover:border-border-strong',
          'focus:border-border-focus focus:outline-none focus:shadow-signal',
          'disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-border-focus shadow-signal',
        )}
      >
        <span
          className={cn('min-w-0 flex-1 truncate', !selected && 'text-fg-disabled')}
          title={selected?.label}
        >
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-fg-soft transition-transform duration-150',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={
            activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined
          }
          onKeyDown={onListKeyDown}
          className={cn(
            'absolute z-40 mt-1.5 max-h-56 w-full overflow-auto rounded-[8px] border border-border',
            'bg-surface-overlay py-1 shadow-panel',
            'animate-fade-up focus:outline-none',
          )}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value
            const isActive = index === activeIndex
            return (
              <li
                key={opt.value}
                id={`${listId}-opt-${index}`}
                role="option"
                aria-selected={isSelected}
                data-index={index}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => {
                  // Prevent <label> parents from re-clicking the trigger (keeps menu open).
                  event.preventDefault()
                }}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  choose(opt.value)
                }}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm',
                  isActive && 'bg-neutral-secondary-medium',
                  isSelected ? 'text-brand' : 'text-fg',
                )}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="size-3.5 shrink-0" aria-hidden />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
