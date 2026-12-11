import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from '@broke-agent/db/pg/testing'
import { adminCommands, companies, type SystemDb } from '@broke-agent/db/pg'
import { AdminDbError, deleteRow, getRow, listTables, tableRows, updateRow } from '../src/adminDb.ts'

let db: SystemDb
let close: () => Promise<void>
const co = (id: string, i: number) => ({ id, ticker: id.toUpperCase(), isin: `US${i}`, name: `Company ${id}`, aliases: [id], cik: i, status: 'tradable' as const, updatedAt: `2026-12-0${i}T00:00:00Z` })

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
  await db.insert(companies).values([co('aaa', 1), co('bbb', 2), co('ccc', 3)])
})
afterAll(async () => { await close() })

describe('admin database browser', () => {
  it('lists the app tables with columns and primary keys, not pg-boss', async () => {
    const tables = await listTables(db)
    const c = tables.find((t) => t.name === 'companies')!
    expect(c.columns.find((x) => x.name === 'id')).toMatchObject({ primaryKey: true })
    expect(c.columns.find((x) => x.name === 'name')).toMatchObject({ primaryKey: false })
    expect(tables.some((t) => t.name.startsWith('job'))).toBe(false)
  })

  it('pages, sorts newest first and filters by text', async () => {
    const p1 = await tableRows(db, { table: 'companies', pageSize: 2 })
    expect(p1).toMatchObject({ total: 3, sort: 'updated_at', page: 1 })
    expect(p1.rows.map((r) => r.id)).toEqual(['ccc', 'bbb'])
    const p2 = await tableRows(db, { table: 'companies', pageSize: 2, page: 2 })
    expect(p2.rows.map((r) => r.id)).toEqual(['aaa'])
    const found = await tableRows(db, { table: 'companies', q: 'company bbb' })
    expect(found.rows.map((r) => r.id)).toEqual(['bbb'])
  })

  it('refuses unknown tables and columns', async () => {
    await expect(tableRows(db, { table: 'pg_user' })).rejects.toBeInstanceOf(AdminDbError)
    await expect(updateRow(db, 'a', 'companies', { id: 'aaa' }, { 'name; drop table x': '1' })).rejects.toThrow(/unknown column/)
    await expect(updateRow(db, 'a', 'companies', { id: 'aaa' }, { id: 'zzz' })).rejects.toThrow(/primary key/)
  })

  it('edits a row with type casting, and records the old value', async () => {
    const r = await updateRow(db, '0xAdmin', 'companies', { id: 'aaa' }, { name: 'Renamed', cik: '99', aliases: '["x","y"]' })
    expect(r.row).toMatchObject({ name: 'Renamed', cik: 99, aliases: ['x', 'y'] })
    await expect(updateRow(db, 'a', 'companies', { id: 'aaa' }, { cik: 'not a number' })).rejects.toBeInstanceOf(AdminDbError)
    const [log] = await db.select().from(adminCommands).where(eq(adminCommands.command, 'db.update'))
    expect(log).toMatchObject({ requestedBy: '0xadmin', args: { table: 'companies' }, output: { before: { name: 'Company aaa' } } })
  })

  it('deletes one row by key and keeps it in the audit log', async () => {
    await deleteRow(db, 'a', 'companies', { id: 'bbb' })
    await expect(getRow(db, 'companies', { id: 'bbb' })).rejects.toThrow(/not found/)
    const [log] = await db.select().from(adminCommands).where(eq(adminCommands.command, 'db.delete'))
    expect(log.output).toMatchObject({ before: { id: 'bbb' } })
    await expect(deleteRow(db, 'a', 'companies', {})).rejects.toThrow(/missing id/)
  })

  it('works on tables without a time column', async () => {
    const r = await tableRows(db, { table: 'sources' })
    expect(r).toMatchObject({ total: 0, rows: [] })
  })
})
