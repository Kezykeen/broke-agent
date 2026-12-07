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

export function bucketPermissionFromSpend(
  permission: SpendPermission,
  tokenPermissions: string[],
): Bucket['permission'] {
  const periodDays = Math.max(1, Math.round(permission.permission.period / 86_400))
  return {
    usdcCap: BigInt(permission.permission.allowance),
    periodDays,
    expires: new Date(permission.permission.end * 1000).toISOString(),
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
  return requestSpendPermission({
    account: input.account,
    spender: input.spender,
    token: input.token,
    chainId: input.chainId,
    allowance: input.allowance,
    periodInDays: input.periodInDays,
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

export async function readSpendPermissionStatus(permission: SpendPermission) {
  return getPermissionStatus(permission)
}
