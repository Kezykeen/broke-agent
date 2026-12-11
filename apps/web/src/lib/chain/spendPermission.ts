import {
  getPermissionStatus,
  requestRevoke,
  requestSpendPermission,
} from '@base-org/account/spend-permission'
import type { Bucket } from '@broke-agent/contracts'

/** Mirrors `@base-org/account` SpendPermission (SDK does not re-export the type). */
export type StoredSpendPermission = {
  createdAt?: number
  permissionHash?: string
  signature: string
  chainId?: number
  permission: {
    account: string
    spender: string
    token: string
    allowance: string
    period: number
    start: number
    end: number
    salt: string
    extraData: string
  }
}

type SpendPermission = StoredSpendPermission

/** Base Account default when no `end` is passed (uint48 max) — not a real calendar date. */
const ETERNITY_TIMESTAMP = 281474976710655

function asFiniteNumber(value: unknown): number {
  if (typeof value === 'bigint') return Number(value)
  if (typeof value === 'string' || typeof value === 'number') return Number(value)
  return NaN
}

/**
 * SDK may return unix seconds, ms, or the eternity sentinel.
 * Eternity must not be shown as a date (it formats as "2 Aug, 06:31" without a year).
 */
function permissionExpiryIso(
  end: unknown,
  periodSeconds: number,
  start?: unknown,
): string {
  const periodMs = Math.max(periodSeconds, 86_400) * 1000
  const fallbackFromStart = () => {
    const startRaw = asFiniteNumber(start)
    if (Number.isFinite(startRaw) && startRaw > 0) {
      const startMs = startRaw > 1e12 ? startRaw : startRaw * 1000
      if (Number.isFinite(startMs)) return new Date(startMs + periodMs).toISOString()
    }
    return new Date(Date.now() + periodMs).toISOString()
  }

  const raw = asFiniteNumber(end)
  if (!Number.isFinite(raw) || raw <= 0 || raw >= ETERNITY_TIMESTAMP) {
    return fallbackFromStart()
  }

  // Real unix seconds are ~1e9; contract eternity and true ms are >> 1e12.
  // Treat only plausible ms timestamps (< year ~33658) as milliseconds.
  const ms = raw > 1e12 && raw < 1e15 ? raw : raw * 1000
  const d = new Date(ms)
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() > 2100) {
    return fallbackFromStart()
  }
  return d.toISOString()
}

function periodSecondsFromPermission(period: unknown): number {
  const raw =
    typeof period === 'bigint'
      ? Number(period)
      : typeof period === 'string'
        ? Number(period)
        : typeof period === 'number'
          ? period
          : NaN
  if (!Number.isFinite(raw) || raw <= 0) return 30 * 86_400
  // Heuristic: values under ~1000 are day counts from some SDK shapes
  if (raw > 0 && raw < 1000) return Math.round(raw) * 86_400
  return Math.round(raw)
}

/** Display / book expiry from a stored Base Account permission. */
export function expiresIsoFromSpendPermission(
  permission: SpendPermission,
): string {
  const periodSeconds = periodSecondsFromPermission(permission.permission.period)
  return permissionExpiryIso(
    permission.permission.end,
    periodSeconds,
    permission.permission.start,
  )
}

export function bucketPermissionFromSpend(
  permission: SpendPermission,
  tokenPermissions: string[],
): Bucket['permission'] {
  const periodSeconds = periodSecondsFromPermission(permission.permission.period)
  const periodDays = Math.max(1, Math.round(periodSeconds / 86_400))
  return {
    usdcCap: BigInt(permission.permission.allowance),
    periodDays,
    expires: expiresIsoFromSpendPermission(permission),
    hash: permission.permissionHash ?? `perm_${permission.signature.slice(0, 18)}`,
    tokenPermissions,
  }
}

export type RenewSpendInput = {
  account: `0x${string}`
  spender: `0x${string}`
  token: `0x${string}`
  chainId: number
  allowance: bigint
  periodInDays: number
  provider: Parameters<typeof requestSpendPermission>[0]['provider']
}

export async function renewOnChainSpendPermission(input: RenewSpendInput) {
  const days = Math.max(1, input.periodInDays)
  const start = new Date()
  const end = new Date(start.getTime() + days * 86_400_000)
  return requestSpendPermission({
    account: input.account,
    spender: input.spender,
    token: input.token,
    chainId: input.chainId,
    allowance: input.allowance,
    periodInDays: days,
    start,
    end,
    provider: input.provider,
  })
}

export async function revokeOnChainSpendPermission(input: {
  permission: SpendPermission
  provider: Parameters<typeof requestRevoke>[0]['provider']
}) {
  return requestRevoke({
    permission: input.permission,
    provider: input.provider,
  })
}

function isBenignRevokeFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /revoked|expired|not active|already|invalid permission|no longer valid/i.test(
    msg,
  )
}

function isUserRejected(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /user rejected|user denied|denied request|cancelled|canceled/i.test(msg)
}

/**
 * Replace a live grant: revoke the previous permission (if any), then authorize
 * a new one. Base spend permissions are immutable — raise/lower always means
 * a new signature, and the old grant must not stay spendable.
 */
export async function replaceOnChainSpendPermission(input: RenewSpendInput & {
  previous?: SpendPermission | null
}) {
  const { previous, ...renewInput } = input
  if (previous) {
    try {
      await revokeOnChainSpendPermission({
        permission: previous,
        provider: renewInput.provider,
      })
    } catch (err) {
      if (isUserRejected(err)) throw err
      if (!isBenignRevokeFailure(err)) throw err
    }
  }
  return renewOnChainSpendPermission(renewInput)
}

export async function readSpendPermissionStatus(permission: SpendPermission) {
  return getPermissionStatus(permission)
}
