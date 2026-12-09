// Result cache (llm_cache table). Key = SHA-256 of the RFC 8785 (JCS) canonical JSON of task + input.
import { createHash } from 'node:crypto';
import type { TaskName, TaskOutput } from '@broke-agent/contracts';

/** Minimal JCS-style canonical JSON: sorted keys, no whitespace. Swap for the `canonicalize` package if needed. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function cacheKey(task: TaskName, input: unknown): string {
  return createHash('sha256').update(canonicalJson({ task, input })).digest('hex');
}

const memory = new Map<string, unknown>(); // TODO: replace with the llm_cache table

export async function cacheGet<T extends TaskName>(task: T, key: string): Promise<TaskOutput[T] | undefined> {
  return memory.get(`${task}:${key}`) as TaskOutput[T] | undefined;
}

export async function cacheSet<T extends TaskName>(task: T, key: string, output: TaskOutput[T]): Promise<void> {
  memory.set(`${task}:${key}`, output);
}
