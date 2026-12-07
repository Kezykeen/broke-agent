import { useEffect, useState } from 'react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { SpendStatusBadge } from './SpendStatusBadge'
import { useBook } from '../../providers/BookProvider'
import { companyById } from '../../data/companies'
import { formatUsdc } from '../../functions/formatMicroUsdc'
import { spendLockReason } from '../../functions/spendLockReason'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { useToast } from '../../providers/ToastProvider'
import type { Bucket } from '@broke-agent/contracts'

const RISK_OPTIONS = [
  { value: 'conservative', label: 'conservative' },
  { value: 'balanced', label: 'balanced' },
  { value: 'aggressive', label: 'aggressive' },
] as const

const AUTO_OPTIONS = [
  { value: 'advisor', label: 'advisor' },
  { value: 'copilot', label: 'copilot' },
  { value: 'autopilot', label: 'autopilot' },
] as const

export function WalletPanel() {
  const {
    bucket,
    snapshot,
    connectedAddress,
    updateBucket,
    renewSpendPermission,
    pauseSpendPermission,
    createNewBucket,
    refreshSnapshot,
    busyKey,
    chainUsdcBalance,
    spendPermissionOnChain,
  } = useBook()
  const walletConfig = useWalletConfig()
  const toast = useToast()

  const [name, setName] = useState(bucket.name)
  const [risk, setRisk] = useState<Bucket['risk']>(bucket.risk)
  const [automation, setAutomation] = useState<Bucket['automation']>(
    bucket.automation,
  )
  const [capUsdc, setCapUsdc] = useState(
    String(Number(bucket.permission.usdcCap) / 1_000_000),
  )
  const [periodDays, setPeriodDays] = useState(
    String(bucket.permission.periodDays),
  )

  useEffect(() => {
    setName(bucket.name)
    setRisk(bucket.risk)
    setAutomation(bucket.automation)
    setCapUsdc(String(Number(bucket.permission.usdcCap) / 1_000_000))
    setPeriodDays(String(bucket.permission.periodDays))
  }, [
    bucket.id,
    bucket.name,
    bucket.risk,
    bucket.automation,
    bucket.permission,
  ])

  const spend = spendLockReason(bucket, snapshot)

  const expiresLabel = new Date(bucket.permission.expires).toLocaleString(
    undefined,
    {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
  )

  async function renewPermission() {
    try {
      await renewSpendPermission({
        usdcCapUsdc: Number(capUsdc) || 500,
        periodDays: Number(periodDays) || 30,
      })
    } catch {
      /* toasted in BookProvider */
    }
  }

  async function saveBucketMeta() {
    try {
      await updateBucket({
        id: bucket.id,
        name: name.trim() || bucket.name,
        risk,
        automation,
      })
      toast.success('Name, risk, and automation saved on server', 'Bucket updated')
    } catch {
      /* toasted in BookProvider */
    }
  }

  const networkLabel = walletConfig.data?.network ?? 'base-sepolia'
  const spenderReady = walletConfig.data?.spenderConfigured ?? false

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Base Account</CardTitle>
              <p className="mt-1 text-sm text-fg-soft">
                Live USDC on {networkLabel} via wagmi + Base Account.
              </p>
            </div>
            <Badge tone={connectedAddress ? 'success' : 'warning'}>
              {connectedAddress ? 'Linked' : 'Guest'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-[10px] border border-border bg-surface-sunken px-3 py-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Address
              </p>
              <p className="mt-1 break-all font-mono text-sm text-fg">
                {connectedAddress ??
                  'Not connected — use Connect Base in the header'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[10px] border border-border px-3 py-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                  On-chain USDC
                </p>
                <p className="mt-1 font-mono text-xl font-semibold">
                  {chainUsdcBalance != null
                    ? formatUsdc(chainUsdcBalance)
                    : '—'}
                </p>
                <p className="mt-1 font-mono text-[10px] text-fg-disabled">
                  {connectedAddress ? 'wallet balanceOf' : 'connect wallet'}
                </p>
              </div>
              <div className="rounded-[10px] border border-border px-3 py-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                  Cap left
                </p>
                <p className="mt-1 font-mono text-xl font-semibold">
                  {formatUsdc(snapshot.allowanceLeft)}
                </p>
                <p className="mt-1 font-mono text-[10px] text-fg-disabled">
                  {spendPermissionOnChain
                    ? 'on-chain remainingSpend'
                    : `of ${formatUsdc(bucket.permission.usdcCap)} period cap`}
                </p>
              </div>
            </div>
            <div className="rounded-[10px] border border-border px-3 py-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Book NAV
              </p>
              <p className="mt-1 font-mono text-lg font-semibold">
                {formatUsdc(bucket.usdcTotal)}
              </p>
              <p className="mt-1 font-mono text-[10px] text-fg-disabled">
                Local mark-to-market book — not chain USDC
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                refreshSnapshot()
                toast.info('Pulled on-chain USDC and spend status', 'Snapshot refreshed')
              }}
            >
              Refresh snapshot
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Spend permission</CardTitle>
              <p className="mt-1 text-sm text-fg-soft">
                I14 — Base Account spend permission (on-chain renew / revoke).
              </p>
            </div>
            <SpendStatusBadge
              spend={spend}
              tone={spend.locked ? 'danger' : 'success'}
            />
          </CardHeader>
          <CardContent className="space-y-3">
            {!spenderReady && (
              <p className="rounded-[8px] border border-warning/30 bg-warning-soft/20 px-3 py-2 font-mono text-xs text-fg-warning">
                Set SPENDER_ADDRESS (or VITE_SPENDER_ADDRESS) so Renew can request
                an on-chain spend permission.
              </p>
            )}
            <label className="block space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                USDC cap
              </span>
              <Input
                type="number"
                min={1}
                step={10}
                value={capUsdc}
                onChange={(e) => setCapUsdc(e.target.value)}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Period (days)
              </span>
              <Input
                type="number"
                min={1}
                max={90}
                value={periodDays}
                onChange={(e) => setPeriodDays(e.target.value)}
              />
            </label>
            <p className="font-mono text-[11px] text-fg-disabled">
              Expires {expiresLabel} · hash{' '}
              {bucket.permission.hash.slice(0, 18)}…
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busyKey === 'renew' || !connectedAddress}
                onClick={() => void renewPermission()}
              >
                {busyKey === 'renew' ? 'Signing…' : 'Renew permission'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busyKey === 'pause'}
                onClick={() => void pauseSpendPermission()}
              >
                {busyKey === 'pause'
                  ? 'Working…'
                  : bucket.status === 'active'
                    ? 'Pause (revoke)'
                    : 'Paused — renew to resume'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bucket · {bucket.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Name
              </span>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Risk
              </span>
              <Select
                aria-label="Risk"
                value={risk}
                options={RISK_OPTIONS}
                onChange={(v) => setRisk(v as Bucket['risk'])}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Automation
              </span>
              <Select
                aria-label="Automation"
                value={automation}
                options={AUTO_OPTIONS}
                onChange={(v) => setAutomation(v as Bucket['automation'])}
              />
            </label>
          </div>

          <ul className="grid gap-2 sm:grid-cols-2">
            {bucket.allocations.map((a) => {
              const c = companyById(a.companyId)
              return (
                <li
                  key={a.companyId}
                  className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2"
                >
                  <span className="font-mono text-sm text-fg">
                    {c?.ticker ?? a.companyId}
                  </span>
                  <span className="font-mono text-xs text-fg-soft">{a.pct}%</span>
                </li>
              )
            })}
          </ul>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void saveBucketMeta()}>
              Save bucket
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void createNewBucket({
                  name: name.trim() || 'Core book',
                  risk,
                  automation,
                  usdcCapUsdc: Number(capUsdc) || 500,
                  periodDays: Number(periodDays) || 30,
                }).catch(() => {
                  /* toasted in BookProvider */
                })
              }
            >
              Mint fresh bucket
            </Button>
          </div>
          <p className="font-mono text-[11px] text-fg-disabled">
            Mint creates a new empty paused book for this wallet via{' '}
            <span className="text-fg-soft">PUT /api/book/state</span> — not an
            on-chain NFT. Cap & pause use Base Account spend permissions when
            spender is configured.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
