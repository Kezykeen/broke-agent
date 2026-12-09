// LLM vendors called over plain fetch. Every vendor is asked for a JSON object answer.
import { HttpError } from './errors.ts';

export interface Message { role: 'system' | 'user' | 'assistant'; content: string }

export interface VendorAnswer {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** USD, when the vendor reports it; undefined means unpriced, not free. */
  costUsd?: number;
}

export interface Vendor {
  id: string;
  model: string;
  call(messages: Message[], signal: AbortSignal): Promise<VendorAnswer>;
}

/** Any OpenAI-compatible chat API: OpenRouter, DeepSeek. */
export function openAiCompatible(opts: { id: string; baseUrl: string; apiKey: string; model: string }): Vendor {
  return {
    id: opts.id,
    model: opts.model,
    async call(messages, signal) {
      const res = await fetch(`${opts.baseUrl}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify({
          model: opts.model,
          messages,
          response_format: { type: 'json_object' },
          usage: { include: true }, // OpenRouter: report cost
        }),
      });
      if (!res.ok) throw new HttpError(res.status, await res.text());
      const body = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
      };
      return {
        text: body.choices?.[0]?.message?.content ?? '',
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
        costUsd: body.usage?.cost,
      };
    },
  };
}

/** Anthropic Messages API, direct. */
export function anthropic(opts: { apiKey: string; model: string; maxTokens?: number }): Vendor {
  return {
    id: 'anthropic',
    model: opts.model,
    async call(messages, signal) {
      const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-api-key': opts.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: opts.model,
          max_tokens: opts.maxTokens ?? 1024,
          system,
          messages: messages.filter((m) => m.role !== 'system'),
        }),
      });
      if (!res.ok) throw new HttpError(res.status, await res.text());
      const body = (await res.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      return {
        text: (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
        inputTokens: body.usage?.input_tokens ?? 0,
        outputTokens: body.usage?.output_tokens ?? 0,
      };
    },
  };
}

/** The vendor chain from the environment, first preferred: DeepSeek, then Anthropic, then OpenRouter. Set LLM_VENDORS to reorder. */
export function vendorsFromEnv(env: Record<string, string | undefined> = process.env): Vendor[] {
  const all: Record<string, () => Vendor | null> = {
    anthropic: () => (env.ANTHROPIC_API_KEY ? anthropic({ apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5' }) : null),
    openrouter: () => (env.OPENROUTER_API_KEY
      ? openAiCompatible({ id: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL ?? 'anthropic/claude-haiku-5.5' })
      : null),
    deepseek: () => (env.DEEPSEEK_API_KEY
      ? openAiCompatible({ id: 'deepseek', baseUrl: 'https://api.deepseek.com', apiKey: env.DEEPSEEK_API_KEY, model: env.DEEPSEEK_MODEL ?? 'deepseek-chat' })
      : null),
  };
  const order = (env.LLM_VENDORS ?? 'deepseek,anthropic,openrouter').split(',').map((s) => s.trim());
  return order.map((id) => all[id]?.() ?? null).filter((v): v is Vendor => v !== null);
}
