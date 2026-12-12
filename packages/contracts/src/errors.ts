// One shared list of trade error codes. Every failure the user can hit maps to
// one code with a plain message, a next step and who has to act. Raw text
// (viem, Postgres) goes to the logs only, never to the user.
// Browser-safe: no imports.

export type TradeErrorCode =
  | 'GAS_LOW'
  | 'SPEND_LIMIT_EXPIRED'
  | 'SPEND_LIMIT_USED'
  | 'USDC_LOW'
  | 'PRICE_STALE'
  | 'SWAP_REVERTED'
  | 'BOOK_CONFLICT'
  | 'DB_UNREACHABLE'
  | 'SETTLE_UNAVAILABLE'
  | 'SETTLE_PENDING'
  | 'SELL_IN_WALLET'
  | 'TRADE_FAILED';

/** What the app offers as the button under the message. */
export type TradeNextStep = 'retry' | 'retry_later' | 'renew_spend' | 'add_usdc' | 'reload' | 'none';

export type TradeErrorWho = 'user' | 'operator' | 'system';

export interface TradeErrorDetails {
  /** Micro-USDC the trade needs. */
  needMicro?: string;
  /** Micro-USDC available (wallet balance or limit left). */
  haveMicro?: string;
  /** For SWAP_REVERTED: whether pulled USDC went back to the user. */
  refunded?: boolean;
  /** Age of the newest price, in minutes. */
  priceAgeMin?: number;
}

/** The body the API sends for a failed trade, and what the app shows. */
export interface TradeErrorBody {
  code: TradeErrorCode;
  message: string;
  /** Short label for the next-step button, e.g. "Renew spend limit". */
  next: string;
  nextStep: TradeNextStep;
  who: TradeErrorWho;
  retryable: boolean;
  details?: TradeErrorDetails;
}

const usd = (micro?: string) =>
  micro === undefined ? '' : `$${(Number(micro) / 1e6).toFixed(2)}`;

type Spec = {
  message: (d: TradeErrorDetails) => string;
  next: string;
  nextStep: TradeNextStep;
  who: TradeErrorWho;
  retryable: boolean;
};

export const TRADE_ERRORS: Record<TradeErrorCode, Spec> = {
  GAS_LOW: {
    message: () => 'Trading is paused while we top up network fees. Nothing was spent.',
    next: 'Try again later', nextStep: 'retry_later', who: 'operator', retryable: true,
  },
  SPEND_LIMIT_EXPIRED: {
    message: () => 'Your spend limit has expired, so nothing was spent.',
    next: 'Renew spend limit', nextStep: 'renew_spend', who: 'user', retryable: true,
  },
  SPEND_LIMIT_USED: {
    message: (d) => d.needMicro && d.haveMicro
      ? `This trade needs ${usd(d.needMicro)} but ${usd(d.haveMicro)} is left on your spend limit.`
      : 'This trade is bigger than what is left on your spend limit.',
    next: 'Renew spend limit', nextStep: 'renew_spend', who: 'user', retryable: true,
  },
  USDC_LOW: {
    message: (d) => d.needMicro && d.haveMicro
      ? `Your wallet has ${usd(d.haveMicro)} USDC; this trade needs ${usd(d.needMicro)}.`
      : 'Your wallet does not have enough USDC for this trade.',
    next: 'Add USDC on Base', nextStep: 'add_usdc', who: 'user', retryable: true,
  },
  PRICE_STALE: {
    message: (d) => d.priceAgeMin !== undefined
      ? `The latest price is ${d.priceAgeMin} minutes old, so we held. Nothing was spent.`
      : 'Prices are out of date, so we held. Nothing was spent.',
    next: 'Retry in a few minutes', nextStep: 'retry_later', who: 'system', retryable: true,
  },
  SWAP_REVERTED: {
    message: (d) => d.refunded === false
      ? 'The swap didn\'t go through. Your USDC is held safely by the app and an admin has been alerted.'
      : 'The swap didn\'t go through. Your USDC is back in your wallet.',
    next: 'Retry', nextStep: 'retry', who: 'user', retryable: true,
  },
  BOOK_CONFLICT: {
    message: () => 'Your plan changed in another tab, so we reloaded it.',
    next: 'Approve again', nextStep: 'reload', who: 'user', retryable: true,
  },
  DB_UNREACHABLE: {
    message: () => 'We can\'t reach our database right now. Nothing was spent.',
    next: 'Try again later', nextStep: 'retry_later', who: 'operator', retryable: true,
  },
  SETTLE_UNAVAILABLE: {
    message: () => 'Trading isn\'t set up for this stock yet. Nothing was spent.',
    next: 'Try again later', nextStep: 'none', who: 'operator', retryable: false,
  },
  // The swap was sent but no receipt came back in time. It may still land, so
  // nothing is refunded automatically: an admin checks the transaction.
  SETTLE_PENDING: {
    message: () => 'Your trade was sent to Base but not confirmed yet. Don\'t retry: an admin will check it and it will show in your history once it lands.',
    next: 'Check back soon', nextStep: 'none', who: 'operator', retryable: false,
  },
  // The agent may only spend USDC (spend permission); it can never move stock out
  // of the user's wallet, so sells must be signed by the user.
  SELL_IN_WALLET: {
    message: () => 'The agent can only spend USDC, so it can\'t sell your shares for you. Nothing was sold or spent.',
    next: 'Dismiss', nextStep: 'none', who: 'user', retryable: false,
  },
  TRADE_FAILED: {
    message: () => 'The trade didn\'t go through. We logged the cause.',
    next: 'Retry', nextStep: 'retry', who: 'system', retryable: true,
  },
};

export function tradeErrorBody(code: TradeErrorCode, details?: TradeErrorDetails): TradeErrorBody {
  const s = TRADE_ERRORS[code];
  return {
    code,
    message: s.message(details ?? {}),
    next: s.next,
    nextStep: s.nextStep,
    who: s.who,
    retryable: s.retryable,
    ...(details ? { details } : {}),
  };
}

/** Thrown by pre-trade checks and settlement; carries its code to the API. */
export class TradeError extends Error {
  readonly code: TradeErrorCode;
  readonly details?: TradeErrorDetails;
  constructor(code: TradeErrorCode, raw?: string, details?: TradeErrorDetails) {
    super(raw ?? code);
    this.name = 'TradeError';
    this.code = code;
    this.details = details;
  }
}

export function isTradeErrorCode(v: unknown): v is TradeErrorCode {
  return typeof v === 'string' && v in TRADE_ERRORS;
}

/** Map any thrown value (viem, Postgres, our own) to a code. */
export function classifyTradeError(err: unknown): { code: TradeErrorCode; details?: TradeErrorDetails; raw: string } {
  if (err instanceof TradeError) return { code: err.code, details: err.details, raw: err.message };
  const raw = err instanceof Error ? err.message : String(err);
  const code: TradeErrorCode =
    /gas required exceeds allowance|insufficient funds for (gas|intrinsic)|insufficient funds for transfer/i.test(raw) ? 'GAS_LOW'
    : /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ETIMEDOUT|getaddrinfo|Failed query|POSTGRES_URL|connection terminated/i.test(raw) ? 'DB_UNREACHABLE'
    : /out of date|stale book|409/i.test(raw) && /book/i.test(raw) ? 'BOOK_CONFLICT'
    : /spend permission.*(expired|revoked|not active)|permission (is )?(expired|revoked)/i.test(raw) ? 'SPEND_LIMIT_EXPIRED'
    : /ExceededSpendPermission|exceed(s|ed)? (the )?(spend|allowance)|remains on your cap/i.test(raw) ? 'SPEND_LIMIT_USED'
    : /transfer amount exceeds balance|exceeds balance/i.test(raw) ? 'USDC_LOW'
    : /SPENDER_PRIVATE_KEY|SWAP_ROUTER|No tokenized stock address|settle adapter not configured/i.test(raw) ? 'SETTLE_UNAVAILABLE'
    : /revert|STF|Too little received|swap failed/i.test(raw) ? 'SWAP_REVERTED'
    : 'TRADE_FAILED';
  return { code, raw };
}

/** Prefix stored in an intent's trace so the app can show the code later. */
export const TRACE_ERROR_PREFIX = 'error:';

export function traceErrorLine(code: TradeErrorCode, details?: TradeErrorDetails): string {
  return `${TRACE_ERROR_PREFIX}${code}${details ? ` ${JSON.stringify(details)}` : ''}`;
}

/** The last error code written to an intent's trace, if any. */
export function errorFromTrace(trace: readonly string[]): TradeErrorBody | null {
  for (let i = trace.length - 1; i >= 0; i--) {
    const line = trace[i];
    if (!line.startsWith(TRACE_ERROR_PREFIX)) continue;
    const rest = line.slice(TRACE_ERROR_PREFIX.length);
    const space = rest.indexOf(' ');
    const code = space === -1 ? rest : rest.slice(0, space);
    if (!isTradeErrorCode(code)) return null;
    let details: TradeErrorDetails | undefined;
    if (space !== -1) {
      try { details = JSON.parse(rest.slice(space + 1)) as TradeErrorDetails; } catch { /* ignore */ }
    }
    return tradeErrorBody(code, details);
  }
  return null;
}
