import { describe, expect, it } from 'vitest'
import { handleBookStateApi } from '../src/bookState.ts'
import { planCreationIn, regionCheck } from '../src/region.ts'

const placeholder = { id: 'p1', status: 'paused', permission: { usdcCap: 0n } }
const grant = { permission: { account: '0xabc' }, signature: '0x1' }

describe('location-based plan restriction', () => {
  it('blocks the US and its territories by IP country; no country means allowed', () => {
    expect(regionCheck({ 'x-vercel-ip-country': 'US' }, {})).toEqual({ country: 'US', blocked: true })
    expect(regionCheck({ 'x-vercel-ip-country': 'pr' }, {}).blocked).toBe(true)
    expect(regionCheck({ 'x-vercel-ip-country': 'NG' }, {}).blocked).toBe(false)
    expect(regionCheck({}, {}).blocked).toBe(false)
    expect(regionCheck({ 'x-vercel-ip-country': 'US' }, { PLAN_BLOCKED_COUNTRIES: '' }).blocked).toBe(false)
    expect(regionCheck({ 'x-vercel-ip-country': 'GB' }, { PLAN_BLOCKED_COUNTRIES: 'gb' }).blocked).toBe(true)
  })

  it('a new wallet may save its default placeholder plan, but nothing more', () => {
    expect(planCreationIn(null, { buckets: [placeholder], bucket: placeholder })).toBeNull()
    const funded = { ...placeholder, status: 'active', permission: { usdcCap: 5_000_000n } }
    expect(planCreationIn(null, { buckets: [funded] })).toBe('creates a plan')
  })

  it('adding a plan or giving one a spend limit is caught; other edits are not', () => {
    const existing = { buckets: [placeholder], bucket: placeholder, spendByBucket: { p1: null } }
    const p2 = { id: 'p2', status: 'paused', permission: { usdcCap: 0n } }
    expect(planCreationIn(existing, { ...existing, buckets: [placeholder, p2] })).toBe('creates a plan')
    expect(planCreationIn(existing, { ...existing, spendByBucket: { p1: grant } })).toBe('sets a spend limit')
    expect(planCreationIn(existing, { ...existing, spendPermission: grant })).toBe('sets a spend limit')
    expect(planCreationIn(existing, { ...existing, bucket: { ...placeholder, name: 'Renamed' } })).toBeNull()
    // A grant that already existed, moved onto the open plan, is not new.
    const had = { ...existing, spendByBucket: { p1: grant } }
    expect(planCreationIn(had, { ...had, spendPermission: grant })).toBeNull()
  })

  it('GET /api/book/region reports the visitor\'s location', async () => {
    const res = await handleBookStateApi('GET', '/api/book/region', new URLSearchParams(), undefined, {
      'x-vercel-ip-country': 'US',
    })
    expect(res?.status).toBe(200)
    expect(res?.body).toMatchObject({ country: 'US', blocked: true })
    expect((res?.body as { message: string }).message).toMatch(/United States/)
  })
})
