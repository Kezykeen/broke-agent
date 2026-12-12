import { NavLink } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { Badge } from '../ui/Badge'
import {
  adminNavItem,
  appPath,
  navMain,
  type AppSection,
} from '../../data/dashboardNav'
import { cn } from '../../lib/cn'

export function Sidebar({
  active,
  onNavigate,
  riskLabel,
  isAdmin = false,
}: {
  active: AppSection
  onNavigate?: () => void
  riskLabel: string
  isAdmin?: boolean
}) {
  // Ideas, Research and News live on the Admin page. Settings live on each plan.
  const mainWithoutSettings = navMain.filter((item) => item.id !== 'settings')
  const top = mainWithoutSettings.slice(0, 1)
  const rest = mainWithoutSettings.slice(1)

  return (
    <div className="flex h-full flex-col">
      <div className="px-1 pb-5">
        <NavLink to="/" onClick={onNavigate}>
          <Logo />
        </NavLink>
        <div className="mt-4 flex items-center gap-2 rounded-[8px] border border-border bg-bg px-2.5 py-2">
          <span className="relative flex size-2 shrink-0">
            <span className="absolute inset-0 animate-pulse-live rounded-full bg-brand" />
            <span className="relative size-2 rounded-full bg-brand" />
          </span>
          <p className="truncate font-mono text-[10px] uppercase tracking-wider text-brand">
            Agent live
          </p>
        </div>
      </div>

      <nav aria-label="Application" className="flex-1 space-y-0.5 overflow-y-auto">
        {top.map((item) => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <NavLink
              key={item.id}
              to={appPath(item.id)}
              data-tour={`nav-${item.id}`}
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

        {rest.map((item) => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <NavLink
              key={item.id}
              to={appPath(item.id)}
              data-tour={`nav-${item.id}`}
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

        {isAdmin && (
          <NavLink
            to={appPath(adminNavItem.id)}
            onClick={onNavigate}
            className={cn(
              'flex w-full cursor-pointer items-center rounded-[8px] px-2.5 py-2 text-sm font-medium transition-colors duration-75',
              active === adminNavItem.id
                ? 'bg-brand-soft text-brand'
                : 'text-fg-soft hover:bg-neutral-secondary-medium hover:text-fg',
            )}
          >
            <adminNavItem.icon className="size-[18px]" aria-hidden />
            <span className="ml-3">{adminNavItem.label}</span>
          </NavLink>
        )}
      </nav>

      <div className="mt-6 rounded-[10px] border border-border bg-bg p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-fg">Plan risk</p>
          <Badge tone="chain" className="normal-case tracking-normal">
            {riskLabel}
          </Badge>
        </div>
        <p className="mt-2 font-mono text-[11px] text-fg-soft">
          How aggressive recommendations can be.
        </p>
      </div>
    </div>
  )
}
