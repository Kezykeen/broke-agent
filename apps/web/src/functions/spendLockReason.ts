import type { Bucket, WalletSnapshot } from '@broke-agent/contracts'

export type SpendLockReason = {
  locked: boolean
  label: 'Spend ready' | 'Spend locked'
  detail: string
}

/** Why spend is ready or locked — label stays short; detail goes in a tooltip. */
export function spendLockReason(
  bucket: Bucket,
  snapshot: WalletSnapshot,
  now = Date.now(),
): SpendLockReason {
  if (snapshot.authorized) {
    return {
      locked: false,
      label: 'Spend ready',
      detail: `${Number(snapshot.allowanceLeft) / 1e6} USDC left this period`,
    }
  }

  if (bucket.status === 'paused') {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Spending is paused — renew spend to allow trades again',
    }
  }

  if (bucket.status === 'closed') {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'This plan is closed',
    }
  }

  const expires = Date.parse(bucket.permission.expires)
  if (!Number.isFinite(expires) || expires <= now) {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Your spend period expired — renew spend to continue',
    }
  }

  if (snapshot.allowanceLeft <= 0n) {
    return {
      locked: true,
      label: 'Spend locked',
      detail: `Your ${Number(bucket.permission.usdcCap) / 1e6} USDC period cap is used up — renew spend for a fresh period`,
    }
  }

  return {
    locked: true,
    label: 'Spend locked',
    detail: 'Spend is not active — activate spend in Plans',
  }
}
