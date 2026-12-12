import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { fetchAdminTrades, type AdminTradeRow } from '../../lib/adminApi'
import { queryKeys } from '../../lib/queryKeys'

const short = (s: string | null, n = 6) => (s ? `${s.slice(0, n + 2)}…${s.slice(-4)}` : '')
const usd = (micro: string | null) => (micro == null ? '—' : `$${(Number(micro) / 1e6).toFixed(2)}`)
const shares = (micro: string | null) => (micro == null ? '—' : (Number(micro) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 }))

const STEP_LABEL: Record<string, string> = {
  spend: 'USDC taken under the spend limit',
  approve: 'Exchange allowed to use it',
  swap_sent: 'Swap sent',
  swap: 'Swap landed',
  refund: 'USDC refunded',
}

function outcome(t: AdminTradeRow): { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' | 'info' } {
  if (t.state === 'confirmed') return { label: t.action === 'sell' ? 'Sold' : 'Bought', tone: 'success' }
  if (t.state === 'failed') return { label: t.failure?.code ?? 'Failed', tone: 'danger' }
  if (t.state === 'created') return { label: 'Queued', tone: 'info' }
  if (t.state === 'submitting' || t.state === 'submitted') return { label: t.failure?.code ?? 'In flight', tone: 'warning' }
  return { label: t.failure?.code ?? t.state, tone: 'neutral' }
}

/**
 * Every approved or Autopilot trade across wallets, newest first: what was
 * ordered, what landed on Base, and links to each transaction. Trades whose
 * decision came from a fake news scenario are marked.
 */
export function AdminTradesTab({
  userId,
  authHeaders,
}: {
  userId: string
  authHeaders: (opts?: { interactive?: boolean }) => Promise<Record<string, string>>
}) {
  const [onlyScenario, setOnlyScenario] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const q = useQuery({
    queryKey: queryKeys.admin.trades(userId),
    queryFn: async () => fetchAdminTrades(await authHeaders({ interactive: false })),
    refetchInterval: 10_000,
  })
  const all = q.data?.trades ?? []
  const trades = onlyScenario ? all.filter((t) => t.scenario) : all

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Trades</CardTitle>
          <p className="mt-1 text-[12px] text-fg-soft">
            Every approved or Autopilot trade and what happened on Base. Run a fake news scenario on your plan, approve it
            in Approvals, and it shows here. Refreshes every 10 seconds.
          </p>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-fg-soft">
          <input type="checkbox" checked={onlyScenario} onChange={(e) => setOnlyScenario(e.target.checked)} />
          Scenario trades only
        </label>
      </CardHeader>
      <CardContent>
        {q.isError ? (
          <p className="text-sm text-danger">Could not load trades: {(q.error as Error).message}</p>
        ) : q.isLoading ? (
          <p className="text-sm text-fg-soft">Loading…</p>
        ) : !trades.length ? (
          <p className="text-sm text-fg-soft">
            {onlyScenario ? 'No scenario trades yet.' : 'No trades yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[12px]">
              <thead className="text-fg-disabled">
                <tr className="border-b border-border">
                  <th className="py-2 pr-3 font-normal">When</th>
                  <th className="py-2 pr-3 font-normal">Stock</th>
                  <th className="py-2 pr-3 font-normal">Outcome</th>
                  <th className="py-2 pr-3 text-right font-normal">USDC</th>
                  <th className="py-2 pr-3 text-right font-normal">Shares</th>
                  <th className="py-2 pr-3 text-right font-normal">Price</th>
                  <th className="py-2 pr-3 font-normal">Wallet · plan</th>
                  <th className="py-2 font-normal">Swap</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => {
                  const o = outcome(t)
                  const isOpen = open === t.intentKey
                  return (
                    <Fragment key={t.intentKey}>
                      <tr
                        className="cursor-pointer border-b border-border hover:bg-neutral-secondary-soft"
                        onClick={() => setOpen(isOpen ? null : t.intentKey)}
                        aria-expanded={isOpen}
                      >
                        <td className="py-2 pr-3 font-mono text-[11px] text-fg-disabled">{new Date(t.at).toLocaleString()}</td>
                        <td className="py-2 pr-3 font-mono text-fg">
                          {t.action === 'sell' ? 'Sell' : 'Buy'} {t.companyId.toUpperCase()}
                          {t.scenario && <Badge tone="neutral" className="ml-2 normal-case tracking-normal">scenario</Badge>}
                        </td>
                        <td className="py-2 pr-3"><Badge tone={o.tone} className="normal-case tracking-normal">{o.label}</Badge></td>
                        <td className="py-2 pr-3 text-right font-mono">{usd(t.usdcAmount)}</td>
                        <td className="py-2 pr-3 text-right font-mono">{shares(t.amountOut ?? (t.action === 'sell' ? t.tokenAmount : null))}</td>
                        <td className="py-2 pr-3 text-right font-mono">{t.price ? `$${t.price.toFixed(2)}` : '—'}</td>
                        <td className="py-2 pr-3 text-fg-soft"><span className="font-mono">{short(t.userId)}</span> · {t.planName}</td>
                        <td className="py-2">
                          {t.txHash ? (
                            <a className="text-brand underline" href={`https://basescan.org/tx/${t.txHash}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                              {short(t.txHash)}
                            </a>
                          ) : '—'}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border">
                          <td colSpan={8} className="bg-neutral-secondary-soft p-3">
                            <div className="space-y-1.5">
                              {t.failure && <p className="text-fg">{t.failure.message}</p>}
                              {t.steps.length ? (
                                <ol className="list-decimal space-y-0.5 pl-5 text-fg-soft">
                                  {t.steps.map(([step, hash]) => (
                                    <li key={`${step}-${hash}`}>
                                      {STEP_LABEL[step] ?? step}:{' '}
                                      <a className="font-mono text-brand underline" href={`https://basescan.org/tx/${hash}`} target="_blank" rel="noreferrer">{short(hash, 10)}</a>
                                    </li>
                                  ))}
                                </ol>
                              ) : (
                                <p className="text-fg-soft">No transaction was sent.</p>
                              )}
                              <p className="font-mono text-[11px] text-fg-disabled">intent {t.intentKey}</p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
