// F15: turn a decision's trace into one plain-language reason for the user.
// Asks Alex's inference service (explain_decision) when it is wired in, and
// falls back to a reason built from the trace, so a missing or failing LLM
// never blocks a decision.
import type { DecisionOutput, Infer } from '@broke-agent/contracts';

export function fallbackReason(out: DecisionOutput): string {
  const stopped = out.trace.find((t) => !t.passed);
  if (!out.intent) return `Hold ${out.score.companyId.toUpperCase()}: ${stopped?.detail ?? 'no signal'}.`;
  const amount = out.intent.usdcAmount !== undefined
    ? `$${(Number(out.intent.usdcAmount) / 1e6).toFixed(2)} of `
    : '';
  return `${out.intent.action === 'buy' ? 'Buy' : 'Sell'} ${amount}${out.score.companyId.toUpperCase()}: `
    + `final score ${out.score.F.toFixed(2)} (news ${out.score.S.toFixed(2)}, research ${out.score.R.toFixed(2)}).`;
}

export async function explainDecision(out: DecisionOutput, runId: string, infer?: Infer): Promise<string> {
  if (!infer) return fallbackReason(out);
  try {
    const res = await infer('explain_decision', {
      trace: out.trace.map((t) => t.detail),
      action: out.intent?.action ?? 'hold',
      companyId: out.score.companyId,
    }, { runId, caller: 'decision' });
    return res.reason?.trim() || fallbackReason(out);
  } catch {
    return fallbackReason(out);
  }
}
