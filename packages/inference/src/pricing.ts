// List prices in USD per million tokens, used to estimate a call's cost when the
// vendor does not report one (DeepSeek and Anthropic do not; OpenRouter does).
// Override with LLM_PRICE_<VENDOR>_IN / _OUT, e.g. LLM_PRICE_DEEPSEEK_IN=0.28.
// Kept on the high side of the published rates, so the daily budget errs safe.
export interface Price { inPerM: number; outPerM: number }

const DEFAULTS: Record<string, Price> = {
  deepseek: { inPerM: 0.28, outPerM: 0.42 },
  anthropic: { inPerM: 0.1, outPerM: 0.5 },     // Haiku 5.5
  openrouter: { inPerM: 0.1, outPerM: 0.5 },
};

export function priceFor(vendor: string, env: Record<string, string | undefined> = process.env): Price | null {
  const base = DEFAULTS[vendor];
  const inEnv = Number(env[`LLM_PRICE_${vendor.toUpperCase()}_IN`]);
  const outEnv = Number(env[`LLM_PRICE_${vendor.toUpperCase()}_OUT`]);
  if (!base && !(inEnv > 0 && outEnv > 0)) return null;
  return { inPerM: inEnv > 0 ? inEnv : base!.inPerM, outPerM: outEnv > 0 ? outEnv : base!.outPerM };
}

export function estimateUsd(vendor: string, inputTokens: number, outputTokens: number): number | undefined {
  const p = priceFor(vendor);
  if (!p) return undefined;
  return (inputTokens * p.inPerM + outputTokens * p.outPerM) / 1e6;
}
