import { desc, eq } from 'drizzle-orm'
import { TradeError, type OrderIntent } from '@broke-agent/contracts'
import { tokenMarks, tokens, type SystemDb } from '@broke-agent/db/pg'
import type { SettlementAdapter } from './execute.ts'
import {
  createOnchainSettlement,
  type SettleContext,
} from './settleOnchain.ts'

/** Newest price older than this holds the trade (matches the engine's maxQuoteAgeSec). */
function maxPriceAgeSec(): number {
  const n = Number(process.env.PRICE_MAX_AGE_SEC ?? '1800')
  return Number.isFinite(n) && n > 0 ? n : 1800
}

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
    checkPrice: async (companyId) => {
      const id = companyId.trim().toLowerCase()
      const [mark] = await opts.db
        .select({ readAt: tokenMarks.readAt, stale: tokenMarks.stale })
        .from(tokenMarks)
        .where(eq(tokenMarks.companyId, id))
        .orderBy(desc(tokenMarks.slot))
        .limit(1)
      if (!mark) throw new TradeError('PRICE_STALE', `no price mark for ${id}`)
      const ageMin = Math.round((Date.now() - Date.parse(mark.readAt)) / 60_000)
      if (mark.stale || ageMin * 60 > maxPriceAgeSec()) {
        throw new TradeError('PRICE_STALE', `newest ${id} mark is ${ageMin} min old (stale=${mark.stale})`, { priceAgeMin: ageMin })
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
