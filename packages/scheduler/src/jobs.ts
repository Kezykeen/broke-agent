// F13: the job graph for the whole system, in one table (PRD "Job graph").
// Each person registers workers only for their own queues; this file owns the
// names, schedules and singleton keys so nobody double-books a time slot.
//
// Every queue uses pg-boss's 'stately' policy: at most one job waiting and one
// running per singleton key, so a slow run never piles up copies of itself.

export type Owner = 'precious' | 'alex' | 'peekay';

export interface JobSpec {
  owner: Owner;
  cron?: string;          // when it runs on a timer (minute hour day month weekday)
  tz?: string;            // default UTC
  note: string;
}

export const JOBS = {
  'universe.build':   { owner: 'precious', cron: '0 6 * * 0', note: 'Sundays 06:00 UTC: refresh the token list and ranks' },
  'prices.update':    { owner: 'precious', cron: '30 21 * * 1-5', note: '21:30 UTC Mon-Fri, after the US close; enqueues research.compute' },
  'research.compute': { owner: 'precious', note: 'after prices.update: metrics, event sensitivity, R' },
  'prices.watch':     { owner: 'precious', cron: '*/15 * * * *', note: 'every 15 min: token_marks; price moves become news.event' },
  'decisions.run':    { owner: 'precious', cron: '45 11 * * 1-5', note: 'after news.run (11:45 UTC fallback until news.run enqueues it); enqueues trades.execute' },
  'news.collect':     { owner: 'alex', cron: '*/10 * * * *', note: 'every 10 min: poll free feeds' },
  'news.run':         { owner: 'alex', cron: '0 11 * * 1-5', note: '11:00 UTC daily sweep; ends by enqueueing decisions.run' },
  'news.event':       { owner: 'alex', note: 'event run for one stock; ends by enqueueing decisions.run with companyId' },
  'trades.execute':   { owner: 'peekay', cron: '35 9 * * 1-5', tz: 'America/New_York', note: '09:35 New York time, 5 min after the open' },
  'ops.topup_float':  { owner: 'peekay', cron: '0 * * * *', note: 'hourly x402 float top-up' },
} as const satisfies Record<string, JobSpec>;

export type JobName = keyof typeof JOBS;

const day = (d: Date) => d.toISOString().slice(0, 10);

/** ISO week, e.g. '2026-W50', for the weekly universe key. */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Singleton keys from the PRD's job table. */
export const keys = {
  universe: (now: Date) => `universe:${isoWeek(now)}`,
  prices: (date: string) => `prices:${date}`,
  research: (date: string) => `research:${date}`,
  watch: (slot: string) => `watch:${slot}`,
  decisions: (now: Date, companyId?: string, trigger?: string) =>
    companyId ? `decisions:${companyId}:${trigger ?? 'event'}` : `decisions:${day(now)}`,
  trade: (intentKey: string) => `trade:${intentKey}`,
};

/** Payload of decisions.run. Alex's news.event passes companyId and trigger. */
export interface DecisionsRunData { companyId?: string; trigger?: string }
