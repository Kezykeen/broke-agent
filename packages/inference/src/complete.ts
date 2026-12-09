// One schema-checked completion with re-asks, same-vendor retries, failover and a hard deadline.
// Design ported from lanesra-inference structured.py (complete, _attempt).
import { callError, fromException, RETRY_SAME_VENDOR, SchemaError, type CallError } from './errors.ts';
import type { Message, Vendor } from './vendors.ts';
import type { VendorHealth } from './routing.ts';

export const MAX_SCHEMA_RETRIES = 2;      // re-asks with the validation error attached
export const MAX_SAME_VENDOR_RETRIES = 1; // the brief: "retry once"
const BACKOFF_MS = [1000, 2000];
const MIN_ATTEMPT_MS = 2000;               // below this, a new try only burns budget

export interface AttemptRecord {
  vendor: string; model: string; attempts: number; inputTokens: number; outputTokens: number;
  costUsd?: number; durationMs: number; error?: CallError;
}

export interface CompleteResult<T> {
  output?: T;
  error?: CallError;
  /** One record per vendor tried, so a failover shows as two rows with their own cost. */
  records: AttemptRecord[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ask one vendor, re-asking on a schema miss. Throws SchemaError when every re-ask fails. */
async function ask<T>(vendor: Vendor, messages: Message[], parse: (raw: unknown) => T, signal: AbortSignal, rec: AttemptRecord): Promise<T> {
  const convo = [...messages];
  let lastProblem = '';
  for (let i = 0; i <= MAX_SCHEMA_RETRIES; i++) {
    const answer = await vendor.call(convo, signal);
    rec.attempts += 1;
    rec.inputTokens += answer.inputTokens;
    rec.outputTokens += answer.outputTokens;
    if (answer.costUsd !== undefined) rec.costUsd = (rec.costUsd ?? 0) + answer.costUsd;
    try {
      const json = JSON.parse(answer.text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      return parse(json);
    } catch (err) {
      lastProblem = (err as Error).message;
      convo.push({ role: 'assistant', content: answer.text });
      convo.push({ role: 'user', content: `That answer was not valid: ${lastProblem}. Answer again with only the corrected JSON object.` });
    }
  }
  throw new SchemaError(`no valid answer after ${MAX_SCHEMA_RETRIES} re-asks: ${lastProblem}`);
}

/** One vendor's share: up to 1 + MAX_SAME_VENDOR_RETRIES tries, inside `deadlineAt`. */
async function attempt<T>(vendor: Vendor, messages: Message[], parse: (raw: unknown) => T, health: VendorHealth, deadlineAt: number) {
  const started = Date.now();
  const rec: AttemptRecord = { vendor: vendor.id, model: vendor.model, attempts: 0, inputTokens: 0, outputTokens: 0, durationMs: 0 };
  let error: CallError | undefined;
  for (let tries = 0; tries <= MAX_SAME_VENDOR_RETRIES; tries++) {
    if (tries) await sleep(Math.max(0, Math.min(BACKOFF_MS[Math.min(tries - 1, BACKOFF_MS.length - 1)], deadlineAt - Date.now())));
    const remaining = deadlineAt - Date.now();
    if (remaining <= MIN_ATTEMPT_MS) {
      error = callError('timeout', 'deadline reached before the call could be made');
      break;
    }
    const watch = health.watch(vendor.id);
    try {
      const output = await ask(vendor, messages, parse, AbortSignal.timeout(remaining), rec);
      watch.answered();
      rec.durationMs = Date.now() - started;
      return { output, rec };
    } catch (err) {
      error = fromException(err);
      if (error.kind === 'timeout') watch.timedOut();
      if (!RETRY_SAME_VENDOR.has(error.kind)) break;
    } finally {
      watch.done();
    }
  }
  rec.durationMs = Date.now() - started;
  rec.error = error;
  return { error, rec };
}

/**
 * Run a completion across the vendor chain. A terminal error (bad request, missing key)
 * stops the chain, since another vendor would fail the same way. `deadlineMs` bounds the
 * whole chain; `vendorTryMs` caps what any vendor with a fallback behind it may spend.
 */
export async function complete<T>(opts: {
  vendors: Vendor[];
  messages: Message[];
  parse: (raw: unknown) => T;
  health: VendorHealth;
  deadlineMs: number;
  vendorTryMs?: number;
}): Promise<CompleteResult<T>> {
  const records: AttemptRecord[] = [];
  if (!opts.vendors.length) {
    return { error: callError('not_configured', 'no LLM vendor configured: set ANTHROPIC_API_KEY, OPENROUTER_API_KEY or DEEPSEEK_API_KEY'), records };
  }
  const byId = new Map(opts.vendors.map((v) => [v.id, v]));
  const chain = opts.health.order([...byId.keys()]).map((id) => byId.get(id)!);
  const deadlineAt = Date.now() + opts.deadlineMs;
  let error: CallError | undefined;

  for (const [i, vendor] of chain.entries()) {
    const now = Date.now();
    if (deadlineAt - now <= MIN_ATTEMPT_MS) {
      error ??= callError('timeout', 'deadline reached before a vendor could be tried');
      break;
    }
    const hasFallback = i < chain.length - 1;
    const vendorDeadline = hasFallback && opts.vendorTryMs
      ? Math.min(deadlineAt, now + opts.health.tryMs(vendor.id, opts.vendorTryMs))
      : deadlineAt;
    const result = await attempt(vendor, opts.messages, opts.parse, opts.health, vendorDeadline);
    records.push(result.rec);
    if (result.error === undefined) return { output: result.output, records };
    error = result.error;
    if (!error.retryable) break;
  }
  return { error, records };
}
