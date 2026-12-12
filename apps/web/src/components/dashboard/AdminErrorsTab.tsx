import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { fetchTradeEvents, type TradeEventRow } from '../../lib/adminApi'
import { queryKeys } from '../../lib/queryKeys'
import { tradeErrorBody, isTradeErrorCode } from '@broke-agent/contracts'

const short = (s: string | null, n = 6) => (s ? `${s.slice(0, n + 2)}…${s.slice(-4)}` : '')

/** Plain message for a code, else the first line of the raw error. */
function headline(e: TradeEventRow): string {
  if (e.code && isTradeErrorCode(e.code)) return tradeErrorBody(e.code).message
  return (e.message ?? `${e.step} ${e.status}`).split('\n')[0]!.slice(0, 200)
}

/** Trade errors and warnings (and, optionally, every trade step), newest first. */
export function AdminErrorsTab({
  userId,
  authHeaders,
}: {
  userId: string
  authHeaders: (opts?: { interactive?: boolean }) => Promise<Record<string, string>>
}) {
  const [level, setLevel] = useState<'problems' | 'all'>('problems')
  const [open, setOpen] = useState<number | null>(null)
  const q = useQuery({
    queryKey: queryKeys.admin.errors(userId, level),
    queryFn: async () => fetchTradeEvents(await authHeaders({ interactive: false }), level),
    refetchInterval: 15_000,
  })
  const events = q.data?.events ?? []

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Trade errors</CardTitle>
          <p className="mt-1 text-[12px] text-fg-soft">
            Every failed or unusual trade step, with its code, transaction and raw error. Refreshes every 15 seconds.
          </p>
        </div>
        <div className="flex gap-1 rounded-[8px] border border-border p-0.5 text-[12px]" role="tablist">
          {(['problems', 'all'] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={level === l}
              onClick={() => setLevel(l)}
              className={level === l ? 'rounded-[6px] bg-brand-soft px-2.5 py-1 text-brand' : 'px-2.5 py-1 text-fg-soft'}
            >
              {l === 'problems' ? 'Errors and warnings' : 'All trade steps'}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {q.isError ? (
          <p className="text-sm text-danger">Could not load trade events: {(q.error as Error).message}</p>
        ) : q.isLoading ? (
          <p className="text-sm text-fg-soft">Loading…</p>
        ) : !events.length ? (
          <p className="text-sm text-fg-soft">
            {level === 'problems' ? 'No trade errors recorded.' : 'No trade steps recorded yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="py-2.5">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
                  aria-expanded={open === e.id}
                  onClick={() => setOpen(open === e.id ? null : e.id)}
                >
                  <span className="w-36 shrink-0 font-mono text-[11px] text-fg-disabled">
                    {new Date(e.at).toLocaleString()}
                  </span>
                  <Badge tone={e.level === 'error' ? 'danger' : e.level === 'warn' ? 'warning' : 'neutral'} className="normal-case tracking-normal">
                    {e.code ?? e.status}
                  </Badge>
                  <span className="font-mono text-[12px] text-fg">{e.companyId?.toUpperCase() ?? ''} {e.step}</span>
                  <span className="min-w-0 flex-1 truncate text-[12px] text-fg-soft">{headline(e)}</span>
                </button>
                {open === e.id && (
                  <div className="mt-2 space-y-1.5 rounded-[8px] border border-border bg-neutral-secondary-soft p-3 text-[12px]">
                    <p className="text-fg-soft">
                      User <span className="font-mono">{short(e.userId)}</span>
                      {e.intentKey && <> · intent <span className="font-mono">{short(e.intentKey, 8)}</span></>}
                      {e.txHash && (
                        <>
                          {' · '}
                          <a className="text-brand underline" href={`https://basescan.org/tx/${e.txHash}`} target="_blank" rel="noreferrer">
                            transaction on Basescan
                          </a>
                        </>
                      )}
                    </p>
                    {e.message && (
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-fg-disabled">{e.message}</pre>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
