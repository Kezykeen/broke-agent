import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { Bucket } from '@broke-agent/contracts'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import {
  WalletPlanDetail,
  WalletPlanDetailSkeleton,
} from './WalletPlanDetail'
import {
  WalletSpendCard,
  WalletSpendCardSkeleton,
} from './WalletSpendCard'
import { PlanAssetsPanel } from './PlanAssetsPanel'
import { PlanTradeHistory } from './PlanTradeHistory'
import { useBook } from '../../providers/BookProvider'
import { spendLockReason } from '../../functions/spendLockReason'
import { expiresIsoFromSpendPermission } from '../../lib/chain/spendPermission'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { planPath } from '../../data/dashboardNav'
import { useToast } from '../../providers/ToastProvider'
import { RegionNotice } from '../shared/RegionNotice'

export function PlanDetailPanel({ planId }: { planId: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const walletConfig = useWalletConfig()
  const {
    buckets,
    bucket,
    snapshot,
    connectedAddress,
    updateBucket,
    selectBucket,
    renewSpendPermission,
    pauseSpendPermission,
    closeBucket,
    busyKey,
    spendPermission,
    bookHydrating,
  } = useBook()

  const target = buckets.find((b) => b.id === planId)
  const [ready, setReady] = useState(bucket.id === planId)
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<'overview' | 'allocation' | 'history'>('overview')
  const [name, setName] = useState(bucket.name)
  const [risk, setRisk] = useState<Bucket['risk']>(bucket.risk)
  const [automation, setAutomation] = useState<Bucket['automation']>(
    bucket.automation,
  )
  const [capUsdc, setCapUsdc] = useState(
    String(Number(bucket.permission.usdcCap) / 1_000_000 || 500),
  )
  const [periodDays, setPeriodDays] = useState(
    String(bucket.permission.periodDays || 30),
  )

  useEffect(() => {
    if (!target) return
    if (bucket.id === planId) {
      setReady(true)
      return
    }
    let cancelled = false
    void selectBucket(planId)
      .then(() => {
        if (!cancelled) setReady(true)
      })
      .catch(() => {
        if (!cancelled) navigate(planPath(), { replace: true })
      })
    return () => {
      cancelled = true
    }
  }, [planId, target, bucket.id, selectBucket, navigate])

  useEffect(() => {
    if (bucket.id !== planId) return
    setName(bucket.name)
    setRisk(bucket.risk)
    setAutomation(bucket.automation)
    const cap = Number(bucket.permission.usdcCap) / 1_000_000
    setCapUsdc(String(cap > 0 ? cap : 500))
    setPeriodDays(String(bucket.permission.periodDays || 30))
    setEditing(false)
  }, [bucket.id, bucket.name, bucket.risk, bucket.automation, bucket.permission, planId])

  useEffect(() => {
    setTab('overview')
  }, [planId])

  if (!target && !bookHydrating) {
    return <Navigate to={planPath()} replace />
  }

  if (bookHydrating || !ready || bucket.id !== planId) {
    return <PlanDetailSkeleton />
  }

  const spend = spendLockReason(bucket, snapshot)
  const expiresSource = spendPermission
    ? expiresIsoFromSpendPermission(spendPermission)
    : bucket.permission.expires
  const expiresAt = Date.parse(expiresSource)
  const hasRealExpiry =
    Number.isFinite(expiresAt) &&
    expiresAt > 0 &&
    bucket.permission.hash !== 'pending_onchain'
  const expiresLabel = hasRealExpiry
    ? new Date(expiresAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const closed = bucket.status === 'closed'
  const ending = busyKey === 'close'
  const hasOnChainGrant =
    Boolean(spendPermission) && bucket.permission.hash !== 'pending_onchain'

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        {!closed && (
          <Button
            size="sm"
            variant="outline"
            loading={ending}
            disabled={busyKey != null}
            onClick={() => {
              void closeBucket(bucket.id)
                .then(() => navigate(planPath()))
                .catch(() => {
                  /* toasted */
                })
            }}
          >
            {ending ? 'Ending…' : 'End plan'}
          </Button>
        )}
      </div>

      <RegionNotice />

      <WalletPlanDetail
        bucket={bucket}
        name={name}
        risk={risk}
        automation={automation}
        editing={editing}
        busyKey={busyKey}
        onNameChange={setName}
        onRiskChange={setRisk}
        onAutomationChange={setAutomation}
        onStartEdit={() => setEditing(true)}
        onCancelEdit={() => {
          setName(bucket.name)
          setRisk(bucket.risk)
          setAutomation(bucket.automation)
          setEditing(false)
        }}
        onSave={() => {
          void updateBucket({
            id: bucket.id,
            name: name.trim() || bucket.name,
            risk,
            automation,
          })
            .then(() => {
              setEditing(false)
              toast.success('Plan details saved', 'Plan updated')
            })
            .catch(() => {
              /* toasted */
            })
        }}
      />

      <div
        role="tablist"
        aria-label="Plan sections"
        className="flex gap-1 rounded-[10px] border border-border bg-surface-sunken/40 p-1"
      >
        {(
          [
            ['overview', 'Overview'],
            ['allocation', 'Allocation'],
            ['history', 'Trade history'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'flex-1 rounded-[8px] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider transition-colors',
              tab === id
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-soft hover:text-fg',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <WalletSpendCard
          spend={spend}
          spenderReady={walletConfig.data?.spenderConfigured ?? false}
          capUsdc={capUsdc}
          periodDays={periodDays}
          expiresLabel={expiresLabel}
          busyKey={busyKey}
          connected={Boolean(connectedAddress)}
          planActive={bucket.status === 'active'}
          planClosed={closed}
          hasOnChainGrant={hasOnChainGrant}
          readOnly={closed}
          onCapChange={setCapUsdc}
          onPeriodChange={setPeriodDays}
          onRenew={() => {
            void renewSpendPermission({
              usdcCapUsdc: Number(capUsdc) || 500,
              periodDays: Number(periodDays) || 30,
            }).catch(() => {
              /* toasted */
            })
          }}
          onPause={() => {
            void pauseSpendPermission().catch(() => {
              /* toasted */
            })
          }}
        />
      ) : null}

      {tab === 'allocation' ? <PlanAssetsPanel bucket={bucket} /> : null}
      {tab === 'history' ? <PlanTradeHistory planId={bucket.id} /> : null}
    </div>
  )
}

function PlanDetailSkeleton() {
  return (
    <div
      className="space-y-4 animate-fade-in"
      role="status"
      aria-busy="true"
      aria-label="Loading plan"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        <Skeleton className="h-8 w-24 rounded-[8px]" />
      </div>
      <WalletPlanDetailSkeleton />
      <Skeleton className="h-10 w-full rounded-[10px]" />
      <WalletSpendCardSkeleton />
    </div>
  )
}

function BackLink() {
  return (
    <Link
      to={planPath()}
      className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-fg-soft transition-colors hover:text-fg"
    >
      <ArrowLeft className="size-3.5" aria-hidden />
      All plans
    </Link>
  )
}
