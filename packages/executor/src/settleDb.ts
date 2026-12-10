import { eq } from 'drizzle-orm'
import type { OrderIntent } from '@broke-agent/contracts'
import { tokens, type SystemDb } from '@broke-agent/db/pg'
import type { SettlementAdapter } from './execute.ts'
import {
  createOnchainSettlement,
  type SettleContext,
} from './settleOnchain.ts'

/** On-chain settlement with token addresses from Postgres `tokens`. */
export function createDbOnchainSettlement(opts: { db: SystemDb }) {
  return createOnchainSettlement({
    resolveToken: async (companyId) => {
      const id = companyId.trim().toLowerCase()
      const rows = await opts.db
        .select()
        .from(tokens)
        .where(eq(tokens.companyId, id))
        .limit(1)
      const row = rows[0]
      if (!row?.address) return null
      return {
        address: row.address as `0x${string}`,
        decimals: row.decimals,
      }
    },
  })
}

export function bindDbSettlement(
  db: SystemDb,
  ctx: SettleContext,
): SettlementAdapter {
  const settle = createDbOnchainSettlement({ db })
  return (intent: OrderIntent) => settle(intent, ctx)
}
