import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import type { Bucket } from '@broke-agent/contracts'
import { WalletOverviewCard } from './WalletOverviewCard'
import { WalletPlanCard } from './WalletPlanCard'
import { WalletSpendCard } from './WalletSpendCard'
import { ConnectWalletModal } from '../shared/ConnectWalletModal'
import { useBook } from '../../providers/BookProvider'
import {
  connectorSupportsSpendLimits,
  isBaseAccountConnector,
} from '../../functions/walletConnectors'
import { spendLockReason } from '../../functions/spendLockReason'
import { useConnectWalletModal } from '../../hooks/useConnectWalletModal'
import { expiresIsoFromSpendPermission } from '../../lib/chain/spendPermission'
import { useWalletConfig } from '../../hooks/useWalletConfig'
import { useToast } from '../../providers/ToastProvider'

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
    spendPermission,
    bookHydrating,
  } = useBook()
  const walletConfig = useWalletConfig()
  const toast = useToast()
  const { connector } = useAccount()
  const {
    open,
    openModal,
    close,
    options,
    connect,
    busy,
    pendingConnectorId,
    error,
  } = useConnectWalletModal()
  const spendCapable = connectorSupportsSpendLimits(connector)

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
    setName(bucket.name)
    setRisk(bucket.risk)
    setAutomation(bucket.automation)
    const cap = Number(bucket.permission.usdcCap) / 1_000_000
    setCapUsdc(String(cap > 0 ? cap : 500))
    setPeriodDays(String(bucket.permission.periodDays || 30))
  }, [
    bucket.id,
    bucket.name,
    bucket.risk,
    bucket.automation,
    bucket.permission,
  ])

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

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid gap-3 lg:grid-cols-2 lg:items-stretch">
        <WalletOverviewCard
          connectedAddress={connectedAddress}
          network={walletConfig.data?.network}
          chainUsdcBalance={chainUsdcBalance}
          allowanceLeft={snapshot.allowanceLeft}
          periodCap={bucket.permission.usdcCap}
          spendOnChain={spendPermissionOnChain}
          bookValue={bucket.usdcTotal}
          onRefresh={() => {
            refreshSnapshot()
            toast.info('Balances updated', 'Wallet')
          }}
        />
        <WalletSpendCard
          spend={spend}
          spenderReady={walletConfig.data?.spenderConfigured ?? false}
          capUsdc={capUsdc}
          periodDays={periodDays}
          expiresLabel={expiresLabel}
          busyKey={busyKey}
          connected={Boolean(connectedAddress)}
          planActive={bucket.status === 'active'}
          spendCapable={spendCapable}
          onCapChange={setCapUsdc}
          onPeriodChange={setPeriodDays}
          onRenew={() => {
            void renewSpendPermission({
              usdcCapUsdc: Number(capUsdc) || 500,
              periodDays: Number(periodDays) || 30,
            }).catch(() => {
              /* toasted in BookProvider */
            })
          }}
          onPause={() => {
            void pauseSpendPermission().catch(() => {
              /* toasted in BookProvider */
            })
          }}
          onUseBaseAccount={() => {
            // Don't disconnect first — RequireWallet would kick to landing.
            const base = options.find(isBaseAccountConnector)
            if (base) connect({ connector: base })
            else openModal()
          }}
        />
      </div>

      <ConnectWalletModal
        open={open}
        onClose={close}
        options={options}
        busy={busy}
        pendingConnectorId={pendingConnectorId}
        error={error}
        onConnect={(next) => connect({ connector: next })}
      />

      <WalletPlanCard
        name={name}
        risk={risk}
        automation={automation}
        allocations={bucket.allocations}
        busyKey={busyKey}
        loading={bookHydrating}
        onNameChange={setName}
        onRiskChange={setRisk}
        onAutomationChange={setAutomation}
        onSave={() => {
          void updateBucket({
            id: bucket.id,
            name: name.trim() || bucket.name,
            risk,
            automation,
          })
            .then(() => toast.success('Name, risk, and automation saved', 'Plan updated'))
            .catch(() => {
              /* toasted in BookProvider */
            })
        }}
        onFresh={() => {
          void createNewBucket({
            name: name.trim() || 'Core book',
            risk,
            automation,
            usdcCapUsdc: Number(capUsdc) || 500,
            periodDays: Number(periodDays) || 30,
          }).catch(() => {
            /* toasted in BookProvider */
          })
        }}
      />
    </div>
  )
}
