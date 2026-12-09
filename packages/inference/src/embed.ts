// F7: embeddings for clustering, on the claim sentence only. voyage-4-lite at
// 512 dimensions when VOYAGE_API_KEY is set. Without a key, a local hashing
// embedding (word and word-pair features) keeps the pipeline and tests running;
// it only matches near-identical wording, so set the key for real clustering.
import { createHash } from 'node:crypto';
import { EMBEDDING_DIMS, type Embed } from '@broke-agent/contracts';
import { HttpError } from './errors.ts';

export const VOYAGE_MODEL = 'voyage-4-lite';
const BATCH = 128;

function normalise(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n > 0 ? v.map((x) => x / n) : v;
}

/** Deterministic feature-hashing embedding. Not semantic: a dev and test stand-in. */
export function hashEmbedding(text: string, dims = EMBEDDING_DIMS): number[] {
  const words = text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}$%.]+/gu) ?? [];
  const features = [...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)];
  const v = new Array<number>(dims).fill(0);
  for (const f of features) {
    const h = createHash('sha256').update(f).digest();
    const idx = h.readUInt32BE(0) % dims;
    v[idx] += h[4] & 1 ? 1 : -1;
  }
  return normalise(v);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}

export function voyageEmbed(apiKey: string, fetchFn: typeof fetch = fetch): Embed {
  return async (texts) => {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const res = await fetchFn('https://api.voyageai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ input: texts.slice(i, i + BATCH), model: VOYAGE_MODEL, output_dimension: EMBEDDING_DIMS, input_type: 'document' }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new HttpError(res.status, await res.text());
      const body = (await res.json()) as { data: { embedding: number[]; index: number }[] };
      out.push(...body.data.sort((a, b) => a.index - b.index).map((d) => d.embedding));
    }
    return out;
  };
}

export const localEmbed: Embed = async (texts) => texts.map((t) => hashEmbedding(t));

/** voyage-4-lite when VOYAGE_API_KEY is set, else the local stand-in. */
export function embedFromEnv(env: Record<string, string | undefined> = process.env): Embed & { model: string } {
  const key = env.VOYAGE_API_KEY?.trim();
  const fn = key ? voyageEmbed(key) : localEmbed;
  return Object.assign(fn, { model: key ? VOYAGE_MODEL : 'local-hash' });
}

export const embed: Embed = (texts) => embedFromEnv()(texts);
