// Error kinds with a derived `retryable` flag, ported from lanesra-inference errors.py and schemas.py.
// The job queue (pg-boss) re-runs only retryable failures; terminal ones fail the job.

export type ErrorKind =
  | 'timeout'          // retryable: took too long
  | 'rate_limit'       // retryable: 429 or concurrency cap
  | 'provider_error'   // retryable: 5xx or transport failure
  | 'out_of_funds'     // retryable elsewhere: the vendor refused for lack of balance
  | 'empty_response'   // retryable once: the model returned nothing usable
  | 'not_configured'   // terminal: no key for this vendor
  | 'bad_request'      // terminal: a 4xx we caused
  | 'budget_exceeded'  // terminal: daily LLM budget spent
  | 'refused'          // terminal: the model refused
  | 'unknown';

export const RETRYABLE_KINDS: ReadonlySet<ErrorKind> = new Set<ErrorKind>([
  'timeout', 'rate_limit', 'provider_error', 'out_of_funds', 'empty_response',
]);

/** Kinds worth re-sending to the same vendor. `empty_response` goes to the next vendor instead. */
export const RETRY_SAME_VENDOR: ReadonlySet<ErrorKind> = new Set<ErrorKind>(['timeout', 'rate_limit', 'provider_error']);

export interface CallError {
  kind: ErrorKind;
  message: string;
  retryable: boolean;
  status?: number;
}

/** Thrown before any request goes out when the daily LLM budget is spent. */
export class BudgetExceeded extends Error {
  override name = 'BudgetExceeded';
}

/** Thrown by an HTTP vendor for a non-2xx answer. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, body: string) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`);
    this.status = status;
    this.name = 'HttpError';
  }
}

/** The model answered, but nothing that passes the task's schema, after every re-ask. */
export class SchemaError extends Error {
  override name = 'SchemaError';
}

export function callError(kind: ErrorKind, message: string, status?: number): CallError {
  return { kind, message: message.slice(0, 500), retryable: RETRYABLE_KINDS.has(kind), status };
}

/** Classify a raw HTTP status. */
export function kindOfStatus(status: number): ErrorKind {
  if (status === 402) return 'out_of_funds';
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'not_configured';
  if (status === 408) return 'timeout';
  if (status >= 500) return 'provider_error';
  if (status >= 400) return 'bad_request';
  return 'unknown';
}

/** Anthropic's low-credit 400 and OpenAI's `insufficient_quota` 429. */
const OUT_OF_FUNDS_MARKERS = ['credit balance is too low', 'insufficient_quota'];

export function kindOf(err: unknown): ErrorKind {
  if (err instanceof BudgetExceeded) return 'budget_exceeded';
  if (err instanceof SchemaError) return 'empty_response';
  const e = err as { name?: string; message?: string; status?: number; cause?: unknown };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'timeout';
  const text = String(e?.message ?? '').toLowerCase();
  if (e?.status === 402 || OUT_OF_FUNDS_MARKERS.some((m) => text.includes(m))) return 'out_of_funds';
  // OpenRouter answers 404 "No endpoints found" while no provider serves a model: the model is down.
  if (e?.status === 404 && text.includes('no endpoints')) return 'provider_error';
  if (typeof e?.status === 'number') return kindOfStatus(e.status);
  // fetch() rejects with a TypeError on network failure.
  if (err instanceof TypeError) return 'provider_error';
  return 'unknown';
}

export function fromException(err: unknown): CallError {
  const e = err as { name?: string; message?: string; status?: number };
  return callError(kindOf(err), `${e?.name ?? 'Error'}: ${e?.message ?? String(err)}`, typeof e?.status === 'number' ? e.status : undefined);
}
