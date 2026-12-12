import type { Bucket } from '@broke-agent/contracts'
import { companyById } from '../data/companies'
import { openPlans } from './bookPlans'

export type OverviewPlanMix = {
  companyId: string
  ticker: string
  name: string
  pct: number
}

export type OverviewPlanRow = {
  id: string
  name: string
  status: Bucket['status']
  risk: Bucket['risk']
  cashLeft: bigint
  mix: OverviewPlanMix[]
}

/** Open plans with the allocation that belongs to each plan. */
export function overviewPlanRows(buckets: readonly Bucket[]): OverviewPlanRow[] {
  const rank = (status: Bucket['status']) => (status === 'active' ? 0 : 1)
  return openPlans(buckets)
    .slice()
    .sort((a, b) => rank(a.status) - rank(b.status) || a.name.localeCompare(b.name))
    .map((plan) => ({
      id: plan.id,
      name: plan.name.trim() || 'Plan',
      status: plan.status,
      risk: plan.risk,
      cashLeft: plan.allocations.reduce((sum, row) => sum + row.cashLeft, 0n),
      mix: plan.allocations
        .slice()
        .sort((a, b) => b.pct - a.pct || a.companyId.localeCompare(b.companyId))
        .map((row) => {
          const company = companyById(row.companyId)
          return {
            companyId: row.companyId,
            ticker: company?.ticker ?? row.companyId.toUpperCase(),
            name: company?.name ?? row.companyId,
            pct: row.pct,
          }
        }),
    }))
}

/** Plan names that currently include a stock. */
export function plansWatching(buckets: readonly Bucket[], companyId: string): string[] {
  return openPlans(buckets)
    .filter((plan) => plan.allocations.some((row) => row.companyId === companyId))
    .map((plan) => plan.name.trim() || 'Plan')
}
