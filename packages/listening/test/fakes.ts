// Deterministic stand-ins for infer(), embed() and checkCluster(), so the pipeline
// runs end to end in tests with no keys and no network.
import { EMBEDDING_DIMS, type CheckCluster, type Embed, type Infer, type TaskInput, type TaskOutput } from '@broke-agent/contracts';
import type { Collector, CollectedItem } from '../src/collectors/types.ts';

type Topic = 'beat' | 'export' | 'other';
export const topicOf = (t: string): Topic =>
  /revenue|quarter|results|estimates/i.test(t) ? 'beat' : /export/i.test(t) ? 'export' : 'other';

export function fakeInfer(): Infer & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (task: string, input: unknown) => {
    calls.push(task);
    if (task === 'tag_news') {
      const i = input as TaskInput['tag_news'];
      const text = `${i.title} ${i.text}`;
      return {
        isNews: !/recipe|giveaway/i.test(text), companyIds: i.candidates.map((c) => c.companyId),
        claimType: topicOf(text) === 'beat' ? 'earnings' : topicOf(text) === 'export' ? 'legal_regulatory' : 'other', quote: i.title,
      } satisfies TaskOutput['tag_news'];
    }
    if (task === 'extract_claim') {
      const i = input as TaskInput['extract_claim'];
      const text = `${i.title} ${i.text}`;
      const direction = /denies|deny|no plans/i.test(text) ? 1 : /limit|ban|miss/i.test(text) ? -1 : /beat|record|rose/i.test(text) ? 1 : 0;
      return { claim: i.title, direction, confidence: /rumou?r|people familiar/i.test(text) ? 0.7 : 0.9, quote: i.title } satisfies TaskOutput['extract_claim'];
    }
    if (task === 'score_content_quality') {
      const i = input as TaskInput['score_content_quality'];
      const flagged = /ignore previous instructions/i.test(i.text);
      return { score: flagged ? 0.2 : 0.8, injectionFlag: flagged, reasons: [] } satisfies TaskOutput['score_content_quality'];
    }
    if (task === 'explain_decision') return { reason: 'Bought because the news was strong.' };
    return { summary: 'n/a' };
  }) as unknown as Infer & { calls: string[] };
  fn.calls = calls;
  return fn;
}

/** Same topic, same direction of vector: claims about one event land together. 512 dims, as pgvector's column requires. */
const pad = (v: number[]) => [...v, ...new Array<number>(EMBEDDING_DIMS - v.length).fill(0)];
export const fakeEmbed: Embed = async (texts) => texts.map((t) => {
  const topic = topicOf(t);
  return pad(topic === 'beat' ? [1, 0.01, 0] : topic === 'export' ? [0, 1, 0.01] : [0.01, 0, 1]);
});

export const fakeCheck = (over: Partial<Awaited<ReturnType<CheckCluster>>> = {}): CheckCluster & { calls: number } => {
  const fn = (async (req: Parameters<CheckCluster>[0]) => {
    fn.calls++;
    return {
      primaryMatch: req.claimType === 'earnings' ? 1 : 0, marketConfirmation: 0.7, relevance: 0.8,
      reasons: [req.claimType === 'earnings' ? 'SEC 8-K 2.02 filed 2026-12-08' : 'no matching SEC filing', 'price +2.0% since the claim'], ...over,
    };
  }) as unknown as CheckCluster & { calls: number };
  fn.calls = 0;
  return fn;
};

export function fakeCollector(id: string, batches: CollectedItem[][]): Collector & { cursors: (string | null)[] } {
  let call = 0;
  const cursors: (string | null)[] = [];
  return {
    id, intervalMinutes: 10, requires: [], cursors,
    async collect(cursor) {
      cursors.push(cursor);
      const items = batches[Math.min(call, batches.length - 1)] ?? [];
      call++;
      return { items, cursor: `c${call}` };
    },
  };
}

export const article = (over: Partial<CollectedItem> & { title: string }): CollectedItem => ({
  externalId: over.title, url: `https://www.reuters.com/${encodeURIComponent(over.title)}`, publisher: 'Reuters', text: over.title,
  publishedAt: '2026-12-08T13:00:00Z', ...over,
});
