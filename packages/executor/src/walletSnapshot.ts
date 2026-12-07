import type { Bucket, MicroUsdc, WalletSnapshot } from '@broke-agent/contracts'

export type SnapshotInput = {
  bucket: Bucket
  /** Live USDC balance when known; falls back to bucket.usdcTotal */
  usdcBalance?: MicroUsdc
  /** USDC already spent against the period cap (from confirmed trades) */
  spentAgainstCap?: MicroUsdc
  now?: Date
}

/**
 * I14/I15 — wallet snapshot used by decide() and the cockpit.
 * Authorization = active bucket + unexpired spend permission + remaining allowance.
 */
export function getWalletSnapshot(input: SnapshotInput): WalletSnapshot {
  const at = (input.now ?? new Date()).toISOString()
  const permission = input.bucket.permission
  const expires = permission?.expires ? Date.parse(permission.expires) : NaN
  const spent = input.spentAgainstCap ?? 0n
  const cap = permission?.usdcCap ?? 0n
  const rawLeft = cap - spent
  const allowanceLeft = rawLeft > 0n ? rawLeft : 0n

  const authorized =
    input.bucket.status === 'active' &&
    Number.isFinite(expires) &&
    expires > Date.now() &&
    allowanceLeft > 0n

  const usdcBalance = input.usdcBalance ?? input.bucket.usdcTotal ?? 0n

  return {
    bucketId: input.bucket.id,
    usdcBalance,
    allowanceLeft,
    authorized,
    at,
  }
}
