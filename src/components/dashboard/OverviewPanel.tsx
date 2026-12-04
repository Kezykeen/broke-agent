import { Check } from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '../ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import {
  buckets,
  decisions,
  holdings,
  kpis,
  portfolioSeries,
  type Priority,
} from '../../data/dashboard'
import { statusTone } from '../../data/dashboardNav'
import { cn } from '../../lib/cn'

export function OverviewPanel({
  priorities,
  togglePriority,
}: {
  priorities: Priority[]
  togglePriority: (id: string) => void
}) {
  const doneCount = priorities.filter((p) => p.done).length

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Portfolio value
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tight">$26.4k</p>
            </div>
            <Badge tone="success" className="normal-case tracking-normal">
              <span aria-hidden>↑</span> +8.4%
            </Badge>
          </CardHeader>
          <CardContent className="h-56 pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={portfolioSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="0" />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--fg-soft)', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  domain={[0, 30]}
                  ticks={[0, 10, 20, 30]}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface-overlay)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    color: 'var(--fg)',
                    fontSize: 12,
                    fontFamily: 'IBM Plex Mono',
                  }}
                  formatter={(value) => [`$${value}k`, 'Value']}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#3dff9a"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#3dff9a', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#07080c', stroke: '#3dff9a', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Needs your OK</CardTitle>
            <p className="font-mono text-xs text-fg-soft">
              {doneCount}/{priorities.length}
            </p>
          </CardHeader>
          <CardContent>
            <ul className="space-y-0.5">
              {priorities.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => togglePriority(item.id)}
                    className="flex w-full cursor-pointer items-start gap-3 rounded-[8px] px-2 py-2.5 text-left transition-colors hover:bg-neutral-secondary-soft"
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border transition-all duration-200',
                        item.done
                          ? 'border-brand bg-brand text-on-brand'
                          : 'border-border-strong bg-transparent',
                      )}
                      aria-hidden
                    >
                      {item.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span
                      className={cn(
                        'text-sm transition-colors',
                        item.done ? 'text-fg-soft line-through' : 'text-fg',
                      )}
                    >
                      {item.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="transition-colors duration-300 hover:border-border-strong">
            <CardContent className="pt-5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                {kpi.label}
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight sm:text-3xl">
                {kpi.value}
              </p>
              <p
                className={cn(
                  'mt-2 font-mono text-xs font-medium',
                  kpi.positive ? 'text-brand' : 'text-fg-danger',
                )}
              >
                {kpi.delta}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top holdings</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {holdings.map((item) => (
                <li key={item.ticker}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-baseline gap-2">
                      <span className="font-mono font-medium text-fg">{item.ticker}</span>
                      <span className="text-fg-soft">{item.name}</span>
                    </span>
                    <span
                      className={cn(
                        'font-mono text-xs',
                        item.positive ? 'text-brand' : 'text-fg-danger',
                      )}
                    >
                      {item.pnl}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-neutral-tertiary">
                    <div
                      className="h-full rounded-full bg-brand/80 transition-[width] duration-700 ease-out"
                      style={{ width: `${item.allocation * 2.2}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Allocation</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3.5">
              {buckets.map((item) => (
                <li key={item.stage} className="flex items-center gap-3">
                  <div className="w-24 shrink-0 font-mono text-xs text-fg-soft">{item.stage}</div>
                  <div className="h-7 flex-1 overflow-hidden rounded-[6px] bg-neutral-tertiary">
                    <div
                      className="flex h-full items-center justify-end rounded-[6px] bg-brand/90 px-2.5 font-mono text-[11px] font-medium text-on-brand transition-[width] duration-700 ease-out"
                      style={{ width: item.width }}
                    >
                      {item.count}%
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Trade history</CardTitle>
          <Badge tone="neutral" className="normal-case tracking-normal">
            Full reasons
          </Badge>
        </CardHeader>
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface-sunken">
              <tr>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Time
                </th>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Ticker
                </th>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Action
                </th>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Score
                </th>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Reason
                </th>
                <th className="px-5 py-3 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-soft sm:px-6">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {decisions.map((row) => (
                <tr
                  key={row.id}
                  className="border-t border-border transition-colors hover:bg-neutral-secondary-soft"
                >
                  <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-mono sm:px-6">
                    {row.time}
                  </td>
                  <th scope="row" className="px-5 py-3.5 font-mono font-medium text-fg sm:px-6">
                    {row.ticker}
                  </th>
                  <td className="px-5 py-3.5 font-mono text-xs sm:px-6">{row.action}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-brand sm:px-6">
                    {row.score.toFixed(2)}
                  </td>
                  <td className="max-w-[280px] truncate px-5 py-3.5 text-fg-soft sm:px-6">
                    {row.reason}
                  </td>
                  <td className="px-5 py-3.5 sm:px-6">
                    <Badge tone={statusTone[row.status]} className="normal-case tracking-normal">
                      {row.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
