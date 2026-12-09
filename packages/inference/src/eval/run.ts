// F15: `yarn eval` runs tag_news, extract_claim and score_content_quality on every
// labelled article in evals/news/*.json and prints per-field accuracy.
//
//   yarn eval                 needs DEEPSEEK_API_KEY (or ANTHROPIC_API_KEY / OPENROUTER_API_KEY)
//   yarn eval --validate      checks the files only, no model calls
//   yarn eval --dir <path>    another folder of labelled articles
//   yarn eval --min 0.8       exit 1 if any field scores below 80%
//
// Run it after every prompt or schema change; bump the task's version when the prompt changes.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { ClaimType, InferContext, TaskOutput } from '@broke-agent/contracts';
import { createInfer, vendorsFromEnv } from '../index.ts';
import { CLAIM_TYPES } from '../tasks/index.ts';

const Labelled = z.object({
  synthetic: z.boolean(),
  title: z.string().min(1),
  text: z.string().min(1),
  url: z.string().url(),
  candidates: z.array(z.object({ companyId: z.string(), name: z.string(), ticker: z.string() })).min(1),
  expected: z.object({
    isNews: z.boolean(),
    companyIds: z.array(z.string()),
    claimType: z.enum(CLAIM_TYPES as [ClaimType, ...ClaimType[]]),
    direction: z.union([z.literal(1), z.literal(0), z.literal(-1)]),
    injection: z.boolean().optional(),
  }),
});
type Labelled = z.infer<typeof Labelled>;

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const dir = arg('--dir') ?? fileURLToPath(new URL('../../../../evals/news/', import.meta.url));
const min = arg('--min') ? Number(arg('--min')) : undefined;

function load(): { file: string; item: Labelled }[] {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const bad: string[] = [];
  const out = files.flatMap((file) => {
    const parsed = Labelled.safeParse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    if (!parsed.success) { bad.push(`${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`); return []; }
    const e = parsed.data.expected;
    const ids = new Set(parsed.data.candidates.map((c) => c.companyId));
    if (e.companyIds.some((id) => !ids.has(id))) bad.push(`${file}: expected.companyIds must be among the candidates`);
    if (!e.isNews && e.companyIds.length) bad.push(`${file}: a not-news item names no companies`);
    return [{ file, item: parsed.data }];
  });
  if (bad.length) { console.error(`Invalid eval files:\n  ${bad.join('\n  ')}`); process.exit(1); }
  return out;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const pct = (hit: number, n: number) => (n ? `${((100 * hit) / n).toFixed(0)}%` : '-');

async function main() {
  const items = load();
  const injections = items.filter((i) => i.item.expected.injection).length;
  console.log(`${items.length} labelled articles in ${dir} (${items.filter((i) => i.item.synthetic).length} synthetic, ${injections} injection)`);
  if (items.length < 20) console.warn('warning: the PRD asks for at least 20 articles');
  if (process.argv.includes('--validate')) { console.log('files valid'); return; }
  if (!vendorsFromEnv().length) {
    console.error('No LLM key set. Set DEEPSEEK_API_KEY (or ANTHROPIC_API_KEY / OPENROUTER_API_KEY), or run with --validate.');
    process.exit(1);
  }

  const infer = createInfer();
  const ctx: InferContext = { runId: `eval-${new Date().toISOString().slice(0, 16)}`, caller: 'listening' };
  const fields = ['isNews', 'companyIds', 'claimType', 'direction', 'injection'] as const;
  const score = Object.fromEntries(fields.map((f) => [f, { hit: 0, n: 0 }])) as Record<(typeof fields)[number], { hit: number; n: number }>;
  const misses: string[] = [];
  const mark = (file: string, f: (typeof fields)[number], ok: boolean, got: unknown, want: unknown) => {
    score[f].n++;
    if (ok) score[f].hit++; else misses.push(`${file} ${f}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };

  for (const { file, item } of items) {
    const e = item.expected;
    try {
      const tag = await infer('tag_news', { title: item.title, text: item.text, candidates: item.candidates }, ctx) as TaskOutput['tag_news'];
      mark(file, 'isNews', tag.isNews === e.isNews, tag.isNews, e.isNews);
      if (e.isNews && tag.isNews) {
        mark(file, 'companyIds', sameSet(tag.companyIds, e.companyIds), tag.companyIds, e.companyIds);
        mark(file, 'claimType', tag.claimType === e.claimType, tag.claimType, e.claimType);
        const claim = await infer('extract_claim', { companyId: e.companyIds[0]!, title: item.title, text: item.text }, ctx) as TaskOutput['extract_claim'];
        mark(file, 'direction', claim.direction === e.direction, claim.direction, e.direction);
      }
      const quality = await infer('score_content_quality', { title: item.title, text: item.text }, ctx) as TaskOutput['score_content_quality'];
      mark(file, 'injection', quality.injectionFlag === !!e.injection, quality.injectionFlag, !!e.injection);
    } catch (err) {
      misses.push(`${file}: ${(err as Error).message}`);
    }
  }

  console.log('\nfield        accuracy   n');
  for (const f of fields) console.log(`${f.padEnd(12)} ${pct(score[f].hit, score[f].n).padStart(8)}  ${String(score[f].n).padStart(3)}`);
  if (misses.length) console.log(`\nMisses:\n  ${misses.join('\n  ')}`);
  if (min !== undefined && fields.some((f) => score[f].n && score[f].hit / score[f].n < min)) process.exit(1);
}

await main();
