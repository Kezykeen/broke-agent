// The runs table: one row per job run, with its result or error, so the team
// can see what ran, when, and what it did.
import { and, eq } from 'drizzle-orm';
import { runs, type SystemDb } from '@broke-agent/db/pg';

/** Has a run with this key already finished? Daily jobs use it to skip repeats. */
export async function alreadyDone(db: SystemDb, job: string, key: string): Promise<boolean> {
  const [row] = await db.select({ id: runs.id }).from(runs)
    .where(and(eq(runs.job, job), eq(runs.key, key), eq(runs.status, 'done'))).limit(1);
  return !!row;
}

export async function withRun<T extends Record<string, unknown>>(
  db: SystemDb, job: string, key: string, fn: (runId: string) => Promise<T>, now = new Date(),
): Promise<T> {
  const id = `${key}@${now.toISOString()}`;
  await db.insert(runs).values({ id, job, key, status: 'running', startedAt: now.toISOString() });
  try {
    const stats = await fn(id);
    await db.update(runs).set({ status: 'done', finishedAt: new Date().toISOString(), stats }).where(eq(runs.id, id));
    return stats;
  } catch (err) {
    await db.update(runs).set({ status: 'failed', finishedAt: new Date().toISOString(), error: (err as Error).stack ?? String(err) }).where(eq(runs.id, id));
    throw err;
  }
}
