import { useEffect, useMemo, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  AdminPanel,
  ApprovalsPanel,
  IdeasPanel,
  ListeningPanel,
  OverviewPanel,
  PlanDetailPanel,
  PlansPanel,
  ResearchPanel,
  SettingsPanel,
  Sidebar,
  TradesPanel,
  WalletConnectButton,
  WalletPanel,
} from '../components/dashboard'
import { SpendStatusBadge } from '../components/dashboard/SpendStatusBadge'
import { WalletAuthBanner } from '../components/dashboard/WalletAuthBanner'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Skeleton } from '../components/ui/Skeleton'
import { useBook } from '../providers/BookProvider'
import { useWalletConfig } from '../hooks/useWalletConfig'
import { isAdminWallet } from '@broke-agent/server/admin-wallets'
import {
  adminNavItem,
  analyticsChildren,
  appPath,
  isAppSection,
  isSettingsTab,
  navMain,
  settingsChildren,
  settingsPath,
  type AppSection,
  type SettingsTab,
} from '../data/dashboardNav'
import { formatNetworkLabel } from '../functions/formatNetworkLabel'
import { spendLockReason } from '../functions/spendLockReason'
import {
  overviewRiskLabel,
  overviewSpend,
  overviewSpendLock,
} from '../functions/overviewWallet'
import { cn } from '../lib/cn'

export function DashboardPage() {
  const { section: sectionParam, sub } = useParams()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [analyticsOpen, setAnalyticsOpen] = useState(true)
  const {
    bucket,
    buckets,
    activeBucketId,
    trades,
    snapshot,
    marketStatus,
    refreshMarket,
    bookHydrating,
    userId,
    capSpendOffsetByBucket,
  } = useBook()
  const isAdmin = isAdminWallet(userId)
  const walletConfig = useWalletConfig()
  const networkLabel = formatNetworkLabel(walletConfig.data?.network)

  const section: AppSection | null = !sectionParam
    ? null
    : isAppSection(sectionParam)
      ? sectionParam
      : null

  const planId = section === 'plans' && sub ? sub : undefined
  const settingsTab: SettingsTab | null =
    section === 'settings' && isSettingsTab(sub) ? sub : null

  // Kill document scroll while the app shell is mounted (body/html can otherwise
  // still move and show empty black below the fixed layout).
  useEffect(() => {
    const html = document.documentElement
    const { body } = document
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
    }
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    return () => {
      html.style.overflow = prev.htmlOverflow
      body.style.overflow = prev.bodyOverflow
      body.style.overscrollBehavior = prev.bodyOverscroll
    }
  }, [])

  useEffect(() => {
    if (sectionParam && !isAppSection(sectionParam)) {
      navigate(appPath('overview'), { replace: true })
    }
  }, [navigate, sectionParam])

  const active: AppSection = section ?? 'overview'
  const lockPanel = active === 'settings'

  const title = useMemo(() => {
    if (active === 'plans' && planId) {
      return bucket.id === planId ? bucket.name || 'Plan' : 'Plan'
    }
    if (active === 'settings') {
      return (
        settingsChildren.find((c) => c.id === settingsTab)?.label ?? 'Settings'
      )
    }
    const all = [
      ...navMain,
      ...analyticsChildren.map((c) => ({ id: c.id, label: c.label })),
      adminNavItem,
    ]
    return all.find((n) => n.id === active)?.label ?? 'Overview'
  }, [active, planId, settingsTab, bucket.id, bucket.name])

  const planScoped = active === 'plans' || active === 'settings'
  const spend = planScoped
    ? spendLockReason(bucket, snapshot)
    : overviewSpendLock(
        overviewSpend({
          buckets,
          trades,
          offsets: capSpendOffsetByBucket,
          activeId: activeBucketId,
          snapshot,
        }),
        buckets,
      )
  const riskLabel = planScoped ? bucket.risk : overviewRiskLabel(buckets)

  if (!sectionParam) {
    return <Navigate to={appPath('overview')} replace />
  }
  if (!section) {
    return <Navigate to={appPath('overview')} replace />
  }
  if (section === 'settings' && !settingsTab) {
    return <Navigate to={settingsPath('preferences')} replace />
  }
  // Stray /app/wallet/:id style paths — drop the junk segment.
  if (sub && section !== 'plans' && section !== 'settings') {
    return <Navigate to={appPath(section)} replace />
  }
  // The admin page exists only for allowlisted wallets (the API checks again).
  // Wait for the wallet to load first, so a refresh on /app/admin doesn't bounce an admin.
  if (section === 'admin' && !isAdmin && !bookHydrating) {
    return <Navigate to={appPath('overview')} replace />
  }

  function go(id: AppSection) {
    navigate(appPath(id))
  }

  return (
    <div className="fixed inset-0 z-0 flex overflow-hidden bg-bg text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex h-full min-h-0 w-full">
        <aside className="hidden h-full w-60 shrink-0 border-r border-border bg-surface px-3 py-4 lg:block">
          <Sidebar
            active={active}
            settingsTab={settingsTab}
            analyticsOpen={analyticsOpen}
            setAnalyticsOpen={setAnalyticsOpen}
            riskLabel={riskLabel}
            isAdmin={isAdmin}
          />
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute inset-0 animate-fade-in bg-black/60"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 w-[min(100%,288px)] animate-fade-up border-r border-border bg-surface px-3 py-4 shadow-panel">
              <div className="mb-2 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Close navigation"
                  onClick={() => setSidebarOpen(false)}
                >
                  <X className="size-4" />
                </Button>
              </div>
              <Sidebar
                active={active}
                settingsTab={settingsTab}
                analyticsOpen={analyticsOpen}
                setAnalyticsOpen={setAnalyticsOpen}
                onNavigate={() => setSidebarOpen(false)}
                riskLabel={riskLabel}
                isAdmin={isAdmin}
              />
            </aside>
          </div>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="z-30 flex shrink-0 items-center gap-3 border-b border-border bg-bg/85 px-4 py-3 backdrop-blur-xl sm:px-6">
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="size-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                App · {networkLabel}
                {planScoped ? ` · ${bucket.automation}` : ' · All plans'}
              </p>
            </div>
            {bookHydrating || marketStatus === 'loading' ? (
              <Skeleton
                className="hidden h-[22px] w-[5.75rem] sm:block"
                aria-label="Loading live prices"
              />
            ) : (
              <Badge
                tone={
                  marketStatus === 'live'
                    ? 'success'
                    : marketStatus === 'error'
                      ? 'danger'
                      : 'warning'
                }
                className="hidden cursor-pointer sm:inline-flex"
                onClick={() => void refreshMarket()}
                title="Refresh live prices"
              >
                {marketStatus === 'live'
                  ? 'Live prices'
                  : marketStatus === 'error'
                    ? 'Prices unavailable'
                    : 'Prices idle'}
              </Badge>
            )}
            <SpendStatusBadge spend={spend} className="hidden sm:inline-flex" />
            <WalletConnectButton />
          </header>

          <main
            id="main-content"
            className={cn(
              'flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6 sm:py-5',
              lockPanel
                ? 'overflow-hidden'
                : 'overflow-y-auto overscroll-contain',
            )}
          >
            <WalletAuthBanner />
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-2">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {title}
              </h1>
              <p className="font-mono text-[11px] text-fg-disabled">
                Asks before it spends
              </p>
            </div>
            <div
              className={cn(
                'mt-4',
                lockPanel
                  ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
                  : 'pb-6',
              )}
            >
              {active === 'overview' && (
                <OverviewPanel
                  onOpenApprovals={() => go('approvals')}
                  onOpenPlans={() => go('plans')}
                  onOpenIdeas={() => go('signals')}
                />
              )}
              {active === 'approvals' && <ApprovalsPanel />}
              {active === 'plans' &&
                (planId ? (
                  <PlanDetailPanel planId={planId} />
                ) : (
                  <PlansPanel />
                ))}
              {active === 'wallet' && <WalletPanel />}
              {active === 'signals' && <IdeasPanel />}
              {active === 'execution' && <TradesPanel />}
              {active === 'settings' && settingsTab && (
                <SettingsPanel tab={settingsTab} />
              )}
              {active === 'research' && <ResearchPanel />}
              {active === 'listening' && <ListeningPanel />}
              {active === 'admin' && isAdmin && <AdminPanel />}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
