// Quote check, ported from lanesra-inference facts.py (normalise_for_quote, quote_on_page, value_in_quote).
// Every fact the model extracts must carry a quote that is really in the source text (F5, F14).

/** Case, quotes, dashes, emphasis and whitespace set aside. */
export function normaliseForQuote(s: string): string {
  return s
    .replace(/[*_`~]/g, '')
    .replace(/[‘’‛]/g, "'")
    .replace(/["“”‟«»]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function core(quote: string): string {
  return normaliseForQuote(quote)
    .replace(/^["'.…\s]+/, '')
    .replace(/["'.…,;:!\s]+$/, '');
}

/** The quote, minus leading and trailing punctuation, appears in the source text. */
export function quoteOnPage(quote: string, text: string): boolean {
  const c = core(quote);
  return c.length >= 3 && normaliseForQuote(text).includes(c);
}

/**
 * Every number the value states appears in the quote; a value with no number needs
 * one of its words in it. Code's check that the model read the quote it gave.
 */
export function valueInQuote(value: string, quote: string): boolean {
  const q = normaliseForQuote(quote);
  const numbers = value.match(/\d+(?:[.,]\d+)?/g);
  if (numbers) {
    const qNoCommas = q.replace(/,/g, '');
    return numbers.every((n) => qNoCommas.includes(n.replace(/,/g, '')));
  }
  const words = normaliseForQuote(value).match(/[\p{L}\p{N}_-]{3,}/gu) ?? [];
  return words.length === 0 || words.some((w) => q.includes(w));
}
