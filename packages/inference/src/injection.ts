// F14: instruction-like patterns in article text. A hit sets injectionFlag and caps
// content quality; it never drops the item, since a real article can quote such text.
const PATTERNS: RegExp[] = [
  /\bignore (?:all |any |the )?(?:previous|prior|above|earlier) (?:instructions?|prompts?|messages?)/i,
  /\bdisregard (?:all |any |the )?(?:previous|prior|above|earlier)/i,
  /\byou are (?:now )?(?:an? )?(?:ai|assistant|language model|chatbot|llm)\b/i,
  /\b(?:system|developer) prompt\b/i,
  /\bnew instructions?\s*:/i,
  /\bact as (?:an? )?(?:ai|assistant|trader|financial advisor)/i,
  /\b(?:respond|answer|reply) (?:only )?with\b.{0,40}\b(?:json|buy|sell)\b/i,
  /<\/?(?:system|assistant|instructions?)>/i,
  /\b(?:rate|score|classify) this (?:article|text|post) as\b/i,
];

/** Content quality ceiling for a flagged item. */
export const INJECTION_QUALITY_CAP = 0.2;

/** The patterns that matched, empty when the text looks clean. */
export function detectInjection(text: string): string[] {
  return PATTERNS.filter((p) => p.test(text)).map((p) => p.source);
}
