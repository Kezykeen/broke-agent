import { NavLink } from 'react-router-dom'
import { Activity, ChevronDown } from 'lucide-react'
import { Logo } from '../brand/Logo'
import { Badge } from '../ui/Badge'
import {
  analyticsChildren,
  appPath,
  navMain,
  type AppSection,
} from '../../data/dashboardNav'
import { cn } from '../../lib/cn'

export function Sidebar({
  active,
  analyticsOpen,
  setAnalyticsOpen,
  onNavigate,
  budgetLeft,
  budgetTotal,
  budgetPct,
  riskLabel,
}: {
  active: AppSection
  analyticsOpen: boolean
  setAnalyticsOpen: (v: boolean) => void
  onNavigate?: () => void
  budgetLeft: string
  budgetTotal: string
  budgetPct: number
  riskLabel: string
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="px-1 pb-5">
        <NavLink to="/" onClick={onNavigate}>
          <Logo />
        </NavLink>
        <div className="mt-4 flex items-center gap-2 rounded-[8px] border border-border bg-bg px-2.5 py-2">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-pulse-live rounded-full bg-brand" />
            <span className="relative size-2 rounded-full bg-brand" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-[10px] uppercase tracking-wider text-brand">
              Agent live
            </p>
            <p className="truncate font-mono text-[10px] text-fg-disabled">
              Risk · {riskLabel}
            </p>
          </div>
        </div>
      </div>

      <nav aria-label="Application" className="flex-1 space-y-0.5 overflow-y-auto">
        {navMain.slice(0, 1).map((item) => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <NavLink
              key={item.id}
              to={appPath(item.id)}
              onClick={onNavigate}
              className={cn(
                'flex w-full cursor-pointer items-center rounded-[8px] px-2.5 py-2 text-sm font-medium transition-colors duration-75',
                isActive
                  ? 'bg-brand-soft text-brand'
                  : 'text-fg-soft hover:bg-neutral-secondary-medium hover:text-fg',
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
              <span className="ml-3">{item.label}</span>
            </NavLink>
          )
        })}

        <div>
          <button
            type="button"
            aria-expanded={analyticsOpen}
            onClick={() => setAnalyticsOpen(!analyticsOpen)}
            className={cn(
              'flex w-full cursor-pointer items-center rounded-[8px] px-2.5 py-2 text-sm font-medium transition-colors duration-75',
              analyticsChildren.some((c) => c.id === active)
                ? 'bg-brand-soft text-brand'
                : 'text-fg-soft hover:bg-neutral-secondary-medium hover:text-fg',
            )}
          >
            <Activity className="size-[18px]" aria-hidden />
            <span className="ml-3 flex-1 text-left">Agent steps</span>
            <ChevronDown
              className={cn(
                'size-4 transition-transform duration-200',
                analyticsOpen && 'rotate-180',
              )}
              aria-hidden
            />
          </button>
          <div
            className={cn(
              'grid transition-[grid-template-rows] duration-200 ease-out',
              analyticsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
            )}
          >
            <div className="overflow-hidden">
              <ul className="mt-0.5 space-y-0.5 pb-1 pl-10">
                {analyticsChildren.map((child) => (
                  <li key={child.id}>
                    <NavLink
                      to={appPath(child.id)}
                      onClick={onNavigate}
                      className={cn(
                        'block w-full cursor-pointer rounded-[6px] px-2 py-1.5 text-left text-sm transition-colors',
                        active === child.id
                          ? 'bg-neutral-tertiary font-medium text-fg'
                          : 'text-fg-soft hover:bg-neutral-secondary-soft hover:text-fg',
                      )}
                    >
                      {child.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {navMain.slice(1).map((item) => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <NavLink
              key={item.id}
              to={appPath(item.id)}
              onClick={onNavigate}
              className={cn(
                'flex w-full cursor-pointer items-center rounded-[8px] px-2.5 py-2 text-sm font-medium transition-colors duration-75',
                isActive
                  ? 'bg-brand-soft text-brand'
                  : 'text-fg-soft hover:bg-neutral-secondary-medium hover:text-fg',
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
              <span className="ml-3">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="mt-6 rounded-[10px] border border-border bg-bg p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-fg">Data budget</p>
          <Badge tone="chain">USDC</Badge>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-500"
            style={{ width: `${budgetPct}%` }}
          />
        </div>
        <p className="mt-2 font-mono text-[11px] text-fg-soft">
          <span className="text-fg">{budgetLeft}</span> / {budgetTotal} USDC left
        </p>
      </div>
    </div>
  )
}
