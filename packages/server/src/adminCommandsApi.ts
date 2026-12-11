// Admin commands API. The admin page queues a command; the worker runs it
// (packages/scheduler/src/adminCommands.ts) and writes back status and output.
//
//   GET  /api/admin/commands   the command list, companies for the forms, recent history
//   POST /api/admin/commands   { command, args } -> queues one; 202 with the new row
import { randomUUID } from 'node:crypto'
import { asc, desc, eq } from 'drizzle-orm'
import { adminCommands, companies, type SystemDb } from '@broke-agent/db/pg'
import { ADMIN_COMMANDS, commandSpec, validateArgs } from '@broke-agent/scheduler/admin-commands'

type Row = typeof adminCommands.$inferSelect

export interface AdminCommandRow {
  id: string; command: string; args: Record<string, string>; status: Row['status'];
  requestedBy: string; requestedAt: string; startedAt: string | null; finishedAt: string | null;
  output: unknown; error: string | null
}

const toIso = (v: string | null) => (v ? new Date(v).toISOString() : null)
const shape = (r: Row): AdminCommandRow => ({
  id: r.id, command: r.command, args: r.args, status: r.status, requestedBy: r.requestedBy,
  requestedAt: toIso(r.requestedAt)!, startedAt: toIso(r.startedAt), finishedAt: toIso(r.finishedAt),
  output: r.output ?? null, error: r.error ?? null,
})

export async function listAdminCommands(db: SystemDb) {
  const [history, cos] = await Promise.all([
    db.select().from(adminCommands).orderBy(desc(adminCommands.requestedAt)).limit(30),
    db.select({ id: companies.id, ticker: companies.ticker, name: companies.name }).from(companies).orderBy(asc(companies.ticker)),
  ])
  return { ok: true as const, commands: ADMIN_COMMANDS, companies: cos, history: history.map(shape) }
}

export async function queueAdminCommand(
  db: SystemDb, requestedBy: string, body: { command?: unknown; args?: unknown }, now = new Date(),
): Promise<{ status: number; body: unknown }> {
  const spec = typeof body.command === 'string' ? commandSpec(body.command) : undefined
  if (!spec) return { status: 400, body: { error: `unknown command; one of ${ADMIN_COMMANDS.map((c) => c.id).join(', ')}` } }
  const checked = validateArgs(spec, (body.args && typeof body.args === 'object' ? body.args : {}) as Record<string, unknown>)
  if ('error' in checked) return { status: 400, body: { error: checked.error } }
  if (checked.args.companyId) {
    const [c] = await db.select({ id: companies.id }).from(companies).where(eq(companies.id, checked.args.companyId))
    if (!c) return { status: 400, body: { error: `unknown company ${checked.args.companyId}` } }
  }
  const [row] = await db.insert(adminCommands).values({
    id: randomUUID(), command: spec.id, args: checked.args, status: 'queued',
    requestedBy: requestedBy.toLowerCase(), requestedAt: now.toISOString(),
  }).returning()
  return { status: 202, body: { ok: true, command: shape(row) } }
}
