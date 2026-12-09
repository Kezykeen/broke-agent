// Result cache key (F5): SHA-256 of the RFC 8785 (JCS) canonical JSON of the task,
// its prompt version and the input. A prompt change bumps the version, so a stale
// answer is never served. Same serializer as decide()'s audit hash.
import { canonicalize, sha256Hex } from '@broke-agent/decision';
import type { TaskName } from '@broke-agent/contracts';

export function cacheKey(task: TaskName, version: string, input: unknown): string {
  return sha256Hex(canonicalize({ task, version, input }));
}
