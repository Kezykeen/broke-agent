// Postgres-backed cache: one row per key in data_cache, with an expiry time.
import { eq } from 'drizzle-orm';
import { dataCache, type SystemDb } from '@broke-agent/db/pg';

export async function cachedJson<T>(db: SystemDb, key: string, ttlSec: number, load: () => Promise<T>, now = () => Date.now()): Promise<T> {
  const [hit] = await db.select().from(dataCache).where(eq(dataCache.key, key));
  if (hit && Date.parse(hit.expiresAt) > now()) return hit.body as T;
  const body = await load();
  const row = { key, body: body as object, fetchedAt: new Date(now()).toISOString(), expiresAt: new Date(now() + ttlSec * 1000).toISOString() };
  await db.insert(dataCache).values(row)
    .onConflictDoUpdate({ target: dataCache.key, set: { body: row.body, fetchedAt: row.fetchedAt, expiresAt: row.expiresAt } });
  return body;
}
