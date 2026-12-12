import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Skeleton } from '../ui/Skeleton'
import { useToast } from '../../providers/ToastProvider'
import { appPath } from '../../data/dashboardNav'
import {
  fetchAdminCommands,
  queueAdminCommand,
  type AdminCommandRow,
  type AdminCommandSpec,
} from '../../lib/adminApi'
import { queryKeys } from '../../lib/queryKeys'
const STATUS_TONE = { queued: 'neutral', running: 'warning', done: 'success', failed: 'danger' } as const

function duration(r: AdminCommandRow): string {
  if (!r.startedAt) return ''
  const end = r.finishedAt ? Date.parse(r.finishedAt) : Date.now()
  const s = Math.max(0, Math.round((end - Date.parse(r.startedAt)) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

type ScenarioOutput = {
  expected?: string
  got?: string
  pass?: boolean
  target?: string
  newsScore?: { S: number; E: number; D: number } | null
  stoppedAt?: string | null
  trace?: string[]
  intent?: { action: string; route: string } | null
}

type SendNewsOutput = {
  news: string
  companyId: string
  expected: string
  newsScore: { S: number; E: number; D: number } | null
  pricesRefreshed: boolean
  skipped: string[]
  plans: {
    bucketId: string; userId: string; planName: string; automation: string
    got: string; stoppedAt: string | null; trace: string[]
    intent: { action: string; route: string; usdcAmount: string | null; tokenAmount: string | null } | null
    queued: boolean
  }[]
}

/** What each plan did with the news. Trades then show in the Trades tab. */
function SentNews({ o }: { o: SendNewsOutput }) {
  const [open, setOpen] = useState<string | null>(null)
  const queued = o.plans.filter((p) => p.queued).length
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span><b>{o.news}</b> news on <b>{o.companyId.toUpperCase()}</b> reached {o.plans.length} plan{o.plans.length === 1 ? '' : 's'}; {queued} trade{queued === 1 ? '' : 's'} queued. Watch them in the Trades tab.</span>
        {o.newsScore && <span className="font-mono text-[12px] text-fg-soft">S {o.newsScore.S} · E {o.newsScore.E} · D {o.newsScore.D}</span>}
        {o.pricesRefreshed && <span className="text-[12px] text-fg-soft">(read fresh prices first)</span>}
      </div>
      <ul className="divide-y divide-border rounded-[8px] border border-border">
        {o.plans.map((p) => (
          <li key={p.bucketId} className="px-3 py-2">
            <button type="button" className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === p.bucketId ? null : p.bucketId)}>
              <Badge tone={p.got === o.expected ? 'success' : 'warning'}>{p.got}</Badge>
              <span className="font-mono text-[12px]">{p.userId.slice(0, 8)}…{p.userId.slice(-4)}</span>
              <span className="text-[12px] text-fg-soft">{p.planName} · {p.automation}</span>
              <span className="text-[12px] text-fg-soft">
                {p.queued ? `trade queued: ${p.intent?.action} ${p.intent?.usdcAmount ? `$${(Number(p.intent.usdcAmount) / 1e6).toFixed(2)}` : ''}`
                  : p.intent?.route === 'suggest' ? 'suggestion in their Approvals'
                  : p.stoppedAt ? `held at ${p.stoppedAt}` : ''}
              </span>
            </button>
            {open === p.bucketId && (
              <ol className="mt-1.5 space-y-0.5 font-mono text-[12px]">
                {p.trace.map((t, i) => <li key={i} className={t.startsWith('STOP') ? 'text-fg-danger' : 'text-fg-soft'}>{t}</li>)}
              </ol>
            )}
          </li>
        ))}
      </ul>
      {o.skipped.length > 0 && <p className="text-[12px] text-fg-soft">Skipped: {o.skipped.join('; ')}</p>}
    </div>
  )
}

/** A scenario result as steps; anything else as JSON. */
function Output({ row }: { row: AdminCommandRow }) {
  const navigate = useNavigate()
  if (row.error) return <pre className="whitespace-pre-wrap font-mono text-[12px] text-fg-danger">{row.error}</pre>
  if (row.output == null) return null
  if (row.command === 'send-news' && Array.isArray((row.output as SendNewsOutput).plans)) return <SentNews o={row.output as SendNewsOutput} />
  const o = row.output as ScenarioOutput
  if (row.command === 'scenario' && Array.isArray(o.trace)) {
    return (
      <div className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={o.pass ? 'success' : 'danger'}>{o.pass ? 'pass' : 'fail'}</Badge>
          <span>expected <b>{o.expected}</b>, got <b>{o.got}</b> for {o.target}</span>
          {o.newsScore && <span className="font-mono text-[12px] text-fg-soft">S {o.newsScore.S} · E {o.newsScore.E} · D {o.newsScore.D}</span>}
        </div>
        <ol className="space-y-0.5 font-mono text-[12px]">
          {o.trace.map((t, i) => (
            <li key={i} className={t.startsWith('STOP') ? 'text-fg-danger' : 'text-fg-soft'}>{t}</li>
          ))}
        </ol>
        {o.intent?.route === 'suggest' && o.target === 'your plan' && (
          <Button size="sm" onClick={() => navigate(appPath('approvals'))}>Open Approvals</Button>
        )}
      </div>
    )
  }
  return <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[12px] text-fg-soft">{JSON.stringify(row.output, null, 2)}</pre>
}

function CommandForm({ spec, companies, onRun, busy }: {
  spec: AdminCommandSpec
  companies: { id: string; ticker: string }[]
  onRun: (args: Record<string, string>) => void
  busy: boolean
}) {
  const [args, setArgs] = useState<Record<string, string>>(() =>
    Object.fromEntries(spec.args.filter((a) => a.kind === 'choice' && a.required).map((a) => [a.name, a.choices?.[0]?.value ?? ''])),
  )
  const set = (k: string, v: string) => setArgs((p) => ({ ...p, [k]: v }))
  const missing = spec.args.some((a) => a.required && !args[a.name])
  return (
    <div className="space-y-2 rounded-[10px] border border-border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-fg">{spec.label}</div>
          <div className="text-[12px] text-fg-soft">{spec.help}</div>
          {spec.caution && <div className="text-[12px] text-fg-warning">{spec.caution}</div>}
        </div>
        <Button size="sm" disabled={busy || missing} onClick={() => onRun(args)}>Run</Button>
      </div>
      {spec.args.length > 0 && (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
          {spec.args.map((a) => (
            <label key={a.name} className="min-w-0 space-y-1 text-[12px] text-fg-soft" title={a.help}>
              <span>{a.label}{a.required ? '' : ' (optional)'}</span>
              {a.kind === 'date' ? (
                <Input type="date" value={args[a.name] ?? ''} onChange={(e) => set(a.name, e.target.value)} />
              ) : a.kind === 'text' ? (
                <Input
                  value={args[a.name] ?? ''}
                  onChange={(e) => set(a.name, e.target.value.trim())}
                  pattern={a.pattern}
                  spellCheck={false}
                  className="font-mono"
                />
              ) : (
                <Select
                  aria-label={a.label}
                  value={args[a.name] ?? ''}
                  onChange={(v) => set(a.name, v)}
                  placeholder={a.required ? 'Choose…' : 'All'}
                  options={a.kind === 'company'
                    ? [...(a.required ? [] : [{ value: '', label: 'All' }]), ...companies.map((c) => ({ value: c.id, label: c.ticker }))]
                    : (a.choices ?? [])}
                />
              )}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

/** Run worker jobs and fake-news scenarios, and watch each one's status and output. */
export function AdminActionsTab({
  userId,
  authHeaders,
}: {
  userId: string
  authHeaders: (opts?: {
    interactive?: boolean
  }) => Promise<Record<string, string>>
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const key = queryKeys.admin.commands(userId)
  const q = useQuery({
    queryKey: key,
    queryFn: async () =>
      fetchAdminCommands(await authHeaders({ interactive: false })),
    // Poll quickly while something is queued or running. The session cookie
    // authorizes these reads, so the wallet is not asked again.
    refetchInterval: (query) => {
      if (!userId || userId === 'anon') return false
      return query.state.data?.history.some(
        (h) => h.status === 'queued' || h.status === 'running',
      )
        ? 3_000
        : 15_000
    },
  })
  const run = useMutation({
    mutationFn: async (v: { command: string; args: Record<string, string> }) =>
      queueAdminCommand(await authHeaders({ interactive: true }), v.command, v.args),
    onSuccess: () => {
      toast.success('Queued. The worker picks it up within a few seconds.')
      void qc.invalidateQueries({ queryKey: key })
    },
    onError: (err) => toast.error((err as Error).message),
  })

  if (q.isError) return <Card><CardContent className="py-6 text-sm text-fg-danger">Could not load commands: {(q.error as Error).message}</CardContent></Card>
  if (!q.data) return <Skeleton className="h-64 w-full rounded-[10px]" />

  const groups = ['Testing', 'Trades', 'Data', 'News', 'Decisions'] as const
  const waiting = q.data.history.find((h) => h.status === 'queued')
  const workerIdle = waiting && Date.now() - Date.parse(waiting.requestedAt) > 30_000

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        {groups.map((g) => {
          const specs = q.data.commands.filter((c) => c.group === g)
          if (!specs.length) return null
          return (
            <Card key={g}>
              <CardHeader><CardTitle>{g}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {specs.map((s) => (
                  <CommandForm key={s.id} spec={s} companies={q.data.companies} busy={run.isPending}
                    onRun={(args) => run.mutate({ command: s.id, args })} />
                ))}
              </CardContent>
            </Card>
          )
        })}
      </div>
      <Card>
        <CardHeader><CardTitle>Recent commands</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {workerIdle && (
            <div className="rounded-[8px] border border-border p-2 text-[12px] text-fg-warning">
              A command has waited over 30s: the worker that runs these does not seem to be running.
            </div>
          )}
          {q.data.history.length === 0 && <span className="text-sm text-fg-disabled">Nothing run yet.</span>}
          {q.data.history.map((r) => (
            <div key={r.id} className="space-y-2 border-b border-border pb-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                <span className="font-medium text-fg">{q.data.commands.find((c) => c.id === r.command)?.label ?? r.command}</span>
                <span className="font-mono text-[12px] text-fg-soft">{Object.values(r.args).join(' · ')}</span>
                <span className="ml-auto text-[12px] text-fg-disabled">
                  {new Date(r.requestedAt).toLocaleTimeString()} {duration(r) && `· ${duration(r)}`}
                </span>
              </div>
              <Output row={r} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
