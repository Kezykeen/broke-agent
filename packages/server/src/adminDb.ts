// Admin database browser: list the app's tables, page through rows, and edit or
// delete one row by its primary key. Only tables in the public schema are
// reachable (pg-boss's own tables are not); every table and column name is checked
// against the catalog before it goes into SQL. Each edit and delete is recorded
// in admin_commands with the row as it was, so a change can be traced and undone.
import { randomUUID } from 'node:crypto'
import { sql, type SQL } from 'drizzle-orm'
import { adminCommands, type SystemDb } from '@broke-agent/db/pg'

type Row = Record<string, unknown>

export interface DbColumn { name: string; type: string; nullable: boolean; primaryKey: boolean }
export interface DbTable { name: string; rows: number; columns: DbColumn[] }

const PAGE_MAX = 100
const CELL_MAX = 240 // characters shown per cell in the list; the full row comes from /row

async function query(db: SystemDb, q: SQL): Promise<Row[]> {
  const res = (await db.execute(q)) as unknown as { rows?: Row[] } | Row[]
  return Array.isArray(res) ? res : (res.rows ?? [])
}

/** Every public table with its columns, primary key and an approximate row count. */
export async function listTables(db: SystemDb): Promise<DbTable[]> {
  const cols = await query(db, sql`
    select c.relname as table, a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
           not a.attnotnull as nullable,
           coalesce(a.attnum = any(i.indkey), false) as pk,
           greatest(coalesce(s.n_live_tup, 0), c.reltuples, 0)::bigint as rows
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    left join pg_index i on i.indrelid = c.oid and i.indisprimary
    left join pg_stat_user_tables s on s.relid = c.oid
    where c.relkind = 'r' and c.relname not like '\\_\\_%'
    order by c.relname, a.attnum`)
  const byName = new Map<string, DbTable>()
  for (const r of cols) {
    const name = String(r.table)
    if (!byName.has(name)) byName.set(name, { name, rows: Number(r.rows), columns: [] })
    byName.get(name)!.columns.push({ name: String(r.name), type: String(r.type), nullable: Boolean(r.nullable), primaryKey: Boolean(r.pk) })
  }
  return [...byName.values()]
}

async function tableSpec(db: SystemDb, table: string): Promise<DbTable> {
  const t = (await listTables(db)).find((x) => x.name === table)
  if (!t) throw new AdminDbError(400, `unknown table ${table}`)
  return t
}

export class AdminDbError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

/** JSON-safe cell: bigints as strings, dates as ISO, long values cut for the list. */
function cell(v: unknown, cut: boolean): unknown {
  if (v == null) return null
  if (typeof v === 'bigint') return v.toString()
  if (v instanceof Date) return v.toISOString()
  if (Buffer.isBuffer(v)) return `<${v.length} bytes>`
  if (typeof v === 'object') {
    if (!cut) return v
    const s = JSON.stringify(v)
    return s.length > CELL_MAX ? `${s.slice(0, CELL_MAX)}…` : v
  }
  if (typeof v === 'string' && cut && v.length > CELL_MAX) return `${v.slice(0, CELL_MAX)}…`
  return v
}
const plainRow = (r: Row, cut: boolean) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v, cut)]))

function keyWhere(t: DbTable, key: Record<string, unknown>): SQL {
  const pk = t.columns.filter((c) => c.primaryKey)
  if (!pk.length) throw new AdminDbError(400, `${t.name} has no primary key, so its rows cannot be edited here`)
  const parts = pk.map((c) => {
    if (!(c.name in key)) throw new AdminDbError(400, `key is missing ${c.name}`)
    return sql`${sql.identifier(c.name)}::text = ${String(key[c.name])}`
  })
  return sql.join(parts, sql` and `)
}

export interface RowsQuery { table: string; page?: number; pageSize?: number; q?: string; sort?: string; dir?: 'asc' | 'desc' }

/** One page of a table, newest first when it has a time column. `q` matches anywhere in the row's text. */
export async function tableRows(db: SystemDb, opts: RowsQuery) {
  const t = await tableSpec(db, opts.table)
  const pageSize = Math.min(Math.max(1, Math.floor(opts.pageSize ?? 25)), PAGE_MAX)
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  const names = t.columns.map((c) => c.name)
  const sortCol = opts.sort && names.includes(opts.sort) ? opts.sort
    : ['updated_at', 'created_at', 'requested_at', 'published_at', 'started_at', 'at', 'date', 'slot'].find((c) => names.includes(c))
      ?? t.columns.find((c) => c.primaryKey)?.name ?? names[0]
  const dir = opts.dir === 'asc' ? sql`asc` : sql`desc`
  // vectors are huge: show their size, not their numbers
  const select = sql.join(t.columns.map((c) => c.type.startsWith('vector')
    ? sql`'<vector>'::text as ${sql.identifier(c.name)}`
    : sql.identifier(c.name)), sql`, `)
  const where = opts.q?.trim() ? sql`where t::text ilike ${`%${opts.q.trim()}%`}` : sql``
  const from = sql`from ${sql.identifier(t.name)} t ${where}`
  const [count] = await query(db, sql`select count(*)::int as n ${from}`)
  const rows = await query(db, sql`select ${select} ${from} order by ${sql.identifier(sortCol)} ${dir} nulls last limit ${pageSize} offset ${(page - 1) * pageSize}`)
  return { ok: true as const, table: t, page, pageSize, total: Number(count?.n ?? 0), sort: sortCol, dir: opts.dir === 'asc' ? 'asc' : 'desc', rows: rows.map((r) => plainRow(r, true)) }
}

async function fullRow(db: SystemDb, t: DbTable, key: Record<string, unknown>): Promise<Row | null> {
  const [r] = await query(db, sql`select * from ${sql.identifier(t.name)} where ${keyWhere(t, key)} limit 2`)
  return r ? plainRow(r, false) : null
}

export async function getRow(db: SystemDb, table: string, key: Record<string, unknown>) {
  const t = await tableSpec(db, table)
  const row = await fullRow(db, t, key)
  if (!row) throw new AdminDbError(404, 'row not found')
  return { ok: true as const, row }
}

async function audit(db: SystemDb, by: string, command: string, args: Record<string, string>, output: unknown) {
  const now = new Date().toISOString()
  await db.insert(adminCommands).values({ id: randomUUID(), command, args, status: 'done', requestedBy: by.toLowerCase(), requestedAt: now, startedAt: now, finishedAt: now, output: output as object })
}

/** Delete one row by primary key. The deleted row is kept in the audit entry. */
export async function deleteRow(db: SystemDb, by: string, table: string, key: Record<string, unknown>) {
  const t = await tableSpec(db, table)
  const before = await fullRow(db, t, key)
  if (!before) throw new AdminDbError(404, 'row not found')
  await query(db, sql`delete from ${sql.identifier(t.name)} where ${keyWhere(t, key)}`)
  await audit(db, by, 'db.delete', { table, key: JSON.stringify(key) }, { before })
  return { ok: true as const, deleted: 1 }
}

/**
 * Change some columns of one row. Values are sent as text (JSON for json columns,
 * null for null) and Postgres casts them to the column's type, so a bad value
 * fails without writing anything. Primary key columns cannot be changed.
 */
export async function updateRow(db: SystemDb, by: string, table: string, key: Record<string, unknown>, values: Record<string, unknown>) {
  const t = await tableSpec(db, table)
  const entries = Object.entries(values)
  if (!entries.length) throw new AdminDbError(400, 'nothing to change')
  const sets = entries.map(([name, v]) => {
    const c = t.columns.find((x) => x.name === name)
    if (!c) throw new AdminDbError(400, `unknown column ${name}`)
    if (c.primaryKey) throw new AdminDbError(400, `${name} is part of the primary key and cannot be changed`)
    if (c.type.startsWith('vector')) throw new AdminDbError(400, `${name} is a vector and cannot be edited here`)
    if (v === null) {
      if (!c.nullable) throw new AdminDbError(400, `${name} cannot be empty`)
      return sql`${sql.identifier(name)} = null`
    }
    const text = typeof v === 'string' ? v : JSON.stringify(v)
    return sql`${sql.identifier(name)} = ${text}::${sql.raw(c.type)}`
  })
  const before = await fullRow(db, t, key)
  if (!before) throw new AdminDbError(404, 'row not found')
  try {
    await query(db, sql`update ${sql.identifier(t.name)} set ${sql.join(sets, sql`, `)} where ${keyWhere(t, key)}`)
  } catch (err) {
    const e = err as { message?: string; cause?: { message?: string } }
    throw new AdminDbError(400, e.cause?.message ?? e.message ?? 'update failed')
  }
  const after = await fullRow(db, t, key)
  await audit(db, by, 'db.update', { table, key: JSON.stringify(key) }, { before, changed: Object.keys(values) })
  return { ok: true as const, row: after }
}
