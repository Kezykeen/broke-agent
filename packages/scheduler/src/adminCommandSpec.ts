// The commands an admin can start from the admin page: the same jobs as the CLI.
// Browser-safe (no imports), shared by the worker (runs them), the API (validates
// them) and the admin page (draws a form for each).

export type ArgKind = 'company' | 'date' | 'choice';

export interface ArgSpec {
  name: string;
  label: string;
  kind: ArgKind;
  required: boolean;
  choices?: { value: string; label: string }[];
  help: string;
}

export interface CommandSpec {
  id: string;
  label: string;
  group: 'Data' | 'News' | 'Decisions' | 'Testing';
  help: string;
  args: ArgSpec[];
  /** Shown before running: what it costs or touches. */
  caution?: string;
}

const company = (required: boolean, help: string): ArgSpec => ({ name: 'companyId', label: 'Company', kind: 'company', required, help });
const date: ArgSpec = { name: 'date', label: 'Date', kind: 'date', required: false, help: 'Trading day, YYYY-MM-DD. Empty: today.' };

export const ADMIN_COMMANDS: CommandSpec[] = [
  { id: 'universe', label: 'Build universe', group: 'Data', args: [],
    help: 'Refresh the tradable token list and ranks from Coinbase. Runs weekly on its own; takes a few minutes.' },
  { id: 'backfill', label: 'Backfill history', group: 'Data', args: [company(false, 'Empty: every company.')],
    help: 'Load up to 10 years of daily prices and fundamentals. Needed once per new company.' },
  { id: 'prices', label: 'Update prices', group: 'Data', args: [date],
    help: 'Store daily prices for one trading day (normally after the US close).' },
  { id: 'research', label: 'Compute research', group: 'Data', args: [date],
    help: 'Metrics, event sensitivity and the research score R for every company.' },
  { id: 'watch', label: 'Read token prices', group: 'Data', args: [],
    help: 'One price-watch pass on Base. Decisions hold when the last price is too old, so run this before testing.' },
  { id: 'collect', label: 'Collect news', group: 'News', args: [],
    help: 'One news collection pass over all feeds.' },
  { id: 'analyse', label: 'Analyse news for a stock', group: 'News', args: [company(true, 'The stock to analyse.')],
    help: 'Run model analysis on pending articles for one stock: claims, clusters and the news score.', caution: 'Uses the LLM budget.' },
  { id: 'news-run', label: 'Full news run', group: 'News', args: [],
    help: 'Collect, then analyse every tradable stock.', caution: 'Uses the LLM budget; can take several minutes.' },
  { id: 'decisions', label: 'Run decisions', group: 'Decisions', args: [company(false, 'Empty: every stock in every plan.')],
    help: 'Score stocks for every active plan and create order intents. Copilot plans get suggestions in Approvals.',
    caution: 'Autopilot plans can trade for real.' },
  { id: 'scenario', label: 'Fake news scenario', group: 'Testing',
    args: [
      { name: 'scenario', label: 'Scenario', kind: 'choice', required: true, help: 'What the fabricated news should cause.',
        choices: [
          { value: 'buy', label: 'Buy: corroborated earnings beat' },
          { value: 'sell', label: 'Sell: corroborated miss and guidance cut' },
          { value: 'hold', label: 'Nothing: one unverified rumour' },
          { value: 'conflict', label: 'Nothing: beat and miss reported together' },
        ] },
      company(true, 'Pick one with a research score near 0 (META, AMZN) so the news decides.'),
      { name: 'target', label: 'Decide for', kind: 'choice', required: true,
        help: 'Your plan: the suggestion appears in your Approvals (plan must be on Copilot and include the stock).',
        choices: [{ value: 'mine', label: 'My plan (see it in Approvals)' }, { value: 'test', label: 'A separate test plan' }] },
    ],
    help: 'Store made-up articles, run the real analysis and decide. Replaces the previous scenario\'s data.',
    caution: 'Approving a suggestion makes a real trade.' },
  { id: 'scenario-clean', label: 'Remove scenario data', group: 'Testing', args: [],
    help: 'Delete the fake articles, their clusters and scores, and any scenario suggestion you did not act on.' },
];

export const commandSpec = (id: string): CommandSpec | undefined => ADMIN_COMMANDS.find((c) => c.id === id);

/** Check and normalise args against the spec. Returns an error message, or the cleaned args. */
export function validateArgs(spec: CommandSpec, raw: Record<string, unknown>): { args: Record<string, string> } | { error: string } {
  const args: Record<string, string> = {};
  for (const a of spec.args) {
    const v = typeof raw[a.name] === 'string' ? (raw[a.name] as string).trim() : '';
    if (!v) {
      if (a.required) return { error: `${a.label} is required` };
      continue;
    }
    if (a.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: `${a.label} must be YYYY-MM-DD` };
    if (a.kind === 'company' && !/^[a-z0-9._-]{1,32}$/.test(v)) return { error: `${a.label} is not a company id` };
    if (a.kind === 'choice' && !a.choices?.some((c) => c.value === v)) return { error: `${a.label} must be one of ${a.choices?.map((c) => c.value).join(', ')}` };
    args[a.name] = v;
  }
  return { args };
}
