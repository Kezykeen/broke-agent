import type { MicroUsdc } from './common.ts'
import type { Bucket } from './wallet.ts'

export type CreateBucketInput = {
  userId: string
  name: string
  usdcTotal: MicroUsdc
  risk: Bucket['risk']
  automation: Bucket['automation']
  usdcCap: MicroUsdc
  periodDays: number
  companyIds?: string[]
}

export function createBucket(input: CreateBucketInput): Bucket {
  const id = `bucket_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const expires = new Date(Date.now() + input.periodDays * 86_400_000).toISOString()
  const companies = input.companyIds?.length ? input.companyIds : ['nvda', 'aapl', 'msft']
  const pct = Math.floor(100 / companies.length)
  const remainder = 100 - pct * companies.length

  const allocations = companies.map((companyId, i) => {
    const share = pct + (i === 0 ? remainder : 0)
    return {
      companyId,
      pct: share,
      cashLeft: (input.usdcTotal * BigInt(share)) / 100n,
      tokenHeld: 0n,
    }
  })

  // Fix residual micros from integer division so cash sums to usdcTotal
  const cashSum = allocations.reduce((s, a) => s + a.cashLeft, 0n)
  if (allocations[0] && cashSum !== input.usdcTotal) {
    allocations[0] = {
      ...allocations[0],
      cashLeft: allocations[0].cashLeft + (input.usdcTotal - cashSum),
    }
  }

  return {
    id,
    userId: input.userId,
    name: input.name,
    usdcTotal: input.usdcTotal,
    risk: input.risk,
    automation: input.automation,
    allocations,
    permission: {
      usdcCap: input.usdcCap,
      periodDays: input.periodDays,
      expires,
      hash: `perm_${id}`,
      tokenPermissions: companies.map((c) => `trade:${c}`),
    },
    status: 'active',
  }
}
