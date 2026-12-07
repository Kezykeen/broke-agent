import type { Bucket, WalletSnapshot } from '@broke-agent/contracts'

export type SpendLockReason = {
  locked: boolean
  label: 'Spend armed' | 'Spend locked'
  detail: string
}

/** Why spend is armed or locked — label stays short; detail goes in a tooltip. */
export function spendLockReason(
  bucket: Bucket,
  snapshot: WalletSnapshot,
  now = Date.now(),
): SpendLockReason {
  if (snapshot.authorized) {
    return {
      locked: false,
      label: 'Spend armed',
      detail: `${Number(snapshot.allowanceLeft) / 1e6} USDC remaining on the period cap`,
    }
  }

  if (bucket.status === 'paused') {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Bucket is paused — resume it to allow agent spends',
    }
  }

  if (bucket.status === 'closed') {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Bucket is closed',
    }
  }

  const expires = Date.parse(bucket.permission.expires)
  if (!Number.isFinite(expires) || expires <= now) {
    return {
      locked: true,
      label: 'Spend locked',
      detail: 'Spend permission window expired — renew to continue',
    }
  }

  if (snapshot.allowanceLeft <= 0n) {
    return {
      locked: true,
      label: 'Spend locked',
      detail: `Period cap of ${Number(bucket.permission.usdcCap) / 1e6} USDC is used up — renew for a fresh period`,
    }
  }

  return {
    locked: true,
    label: 'Spend locked',
    detail: 'Spend permission is not authorized',
  }
}
