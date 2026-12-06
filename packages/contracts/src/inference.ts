// I7: the inference API. Every model call in the system goes through infer().
import type { ClaimType } from './common.ts';

export interface TaskInput {
  tag_news: { title: string; text: string; candidates: { companyId: string; name: string; ticker: string }[] };
  extract_claim: { companyId: string; title: string; text: string };
  score_content_quality: { title: string; text: string };
  explain_decision: { trace: string[]; action: 'buy' | 'sell' | 'hold'; companyId: string };
  summarise_research: { companyId: string; metrics: Record<string, number> };
}

export interface TaskOutput {
  tag_news: { companyIds: string[]; claimType: ClaimType; isNews: boolean; quote: string };
  extract_claim: { claim: string; direction: 1 | -1 | 0; confidence: number; quote: string };
  score_content_quality: { score: number; injectionFlag: boolean; reasons: string[] };
  explain_decision: { reason: string };
  summarise_research: { summary: string };
}

export type TaskName = keyof TaskInput;

export interface InferContext {
  runId: string;
  caller: 'listening' | 'research' | 'decision' | 'app';
}

export type Infer = <T extends TaskName>(task: T, input: TaskInput[T], ctx: InferContext) => Promise<TaskOutput[T]>;

/** voyage-4-lite, 512 dimensions, claim sentence only. */
export type Embed = (texts: string[]) => Promise<number[][]>;
export const EMBEDDING_DIMS = 512;

/** One row of llm_calls. */
export interface LlmCall {
  id: string; runId: string; task: TaskName; caller: InferContext['caller'];
  model: string; inputTokens: number; outputTokens: number;
  costMicroUsd: bigint; cacheHit: boolean; at: string;
}
