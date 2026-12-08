import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { X402Receipt } from '@broke-agent/contracts'
import { queryKeys } from '../lib/queryKeys'
import { postX402Pay, type X402PayKind } from '../lib/x402Api'

export type PaidFetchVars = {
  kind: X402PayKind
  symbol: string
  payer: string
  purpose: 'listening' | 'research'
  maxPriceMicro: bigint
  budgetRemainingMicro: bigint
  authHeaders: Record<string, string>
}

export function usePaidFetchMutation() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (vars: PaidFetchVars) => {
      const result = await postX402Pay(
        {
          kind: vars.kind,
          symbol: vars.symbol,
          payer: vars.payer,
          runId: `book_${Date.now()}`,
          purpose: vars.purpose,
          maxPriceMicro: vars.maxPriceMicro.toString(),
          budgetRemainingMicro: vars.budgetRemainingMicro.toString(),
        },
        vars.authHeaders,
      )

      const receipt: X402Receipt = {
        id: result.receipt.id,
        runId: result.receipt.runId,
        payer: result.receipt.payer,
        url: result.receipt.url,
        amount: BigInt(result.receipt.amount),
        txHash: result.receipt.txHash,
        purpose: result.receipt.purpose,
      }

      return { ...result, receipt }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.x402.status() })
    },
  })
}
