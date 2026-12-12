// Plain words for the Decisions page: turns the engine's trace (packages/decision
// /src/decide.ts) into sentences a user can read without knowing the maths.
import { errorFromTrace, type TraceStep } from '@broke-agent/contracts'
import type { DecisionRow } from '@broke-agent/server/types'

/** Buy above +line, sell below -line (engineConfig().deadZone in packages/decision). */
export const DECISION_LINE = 0.3

export type CheckLine = { ok: boolean; text: string }

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n)

function lowerFirst(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s
}

function trend(R: number): string {
  if (R >= DECISION_LINE) return 'positive'
  if (R <= -DECISION_LINE) return 'negative'
  return 'neutral'
}

/** One plain line per check the engine ran; steps that are only arithmetic are left out. */
export function checkLines(trace: TraceStep[], ticker: string): CheckLine[] {
  const out: CheckLine[] = []
  for (const t of trace) {
    const ok = t.passed
    switch (t.step) {
      case 'bucket_active':
        out.push({ ok, text: ok ? 'Your plan is on' : 'Held: your plan is paused' })
        break
      case 'token_not_paused':
        out.push({ ok, text: ok ? `${ticker} token is trading normally` : `Held: the ${ticker} token is paused by its issuer` })
        break
      case 'evidence':
        out.push({
          ok,
          text: /No news today/.test(t.detail)
            ? 'No news today, so the research score decided alone'
            : ok ? 'Enough trusted news to act on' : 'Held: there wasn\'t enough trusted news yet',
        })
        break
      case 'disagreement':
        out.push({ ok, text: ok ? 'News sources mostly agree' : 'Held: the news points both ways' })
        break
      case 'dead_zone':
        out.push({ ok, text: ok ? 'The combined score passed the line to act' : 'Held: the combined score wasn\'t strong enough to act' })
        break
      case 'once_per_day': {
        const did = /bought/.test(t.detail) ? 'bought' : 'sold'
        out.push({ ok, text: ok ? `No trade yet today in ${ticker}` : `Held: you already ${did} ${ticker} today` })
        break
      }
      case 'fresh_signal':
        out.push({ ok, text: ok ? 'This is new since the last trade' : 'Held: it\'s the same signal as the last trade, so it\'s old news' })
        break
      case 'size':
        out.push({ ok: true, text: `Trade size: ${t.detail}` })
        break
      case 'guardrail:stale_price': {
        const mins = /(\d+) min old/.exec(t.detail)?.[1]
        out.push({ ok, text: ok ? `Price was ${mins ?? 'a few'} minutes old, fine` : 'Held: the price was too old to trade on' })
        break
      }
      case 'guardrail:price_gap': {
        const gap = /gap (-?[\d.]+)%/.exec(t.detail)?.[1]
        out.push({
          ok,
          text: ok
            ? `Token price matched the real share price${gap ? ` (${gap}% apart)` : ''}`
            : `Held: the token price was too far from the real share price${gap ? ` (${gap}%)` : ''}`,
        })
        break
      }
      case 'guardrail:authorized':
        out.push({ ok, text: ok ? 'Your spend limit is valid' : 'Held: your spend limit is missing, expired or used up' })
        break
      case 'guardrail:spend_limits':
        out.push({ ok: true, text: /^Cut/.test(t.detail) ? 'Made smaller to fit your plan\'s cash, daily cap and spend limit' : 'Within your plan\'s cash, daily cap and spend limit' })
        break
      case 'guardrail:min_trade':
        out.push({ ok, text: ok ? 'Big enough to be worth the fees' : /Nothing held/.test(t.detail) ? `Held: you don't hold any ${ticker} to sell` : 'Held: the trade would be under $1, too small to be worth the fees' })
        break
      case 'route':
        out.push({ ok: true, text: /Autopilot: queued/.test(t.detail) ? 'Autopilot: sent to trade on its own' : 'Waits for your approval' })
        break
      default:
        if (t.step !== 'final_score') out.push({ ok, text: t.detail })
    }
  }
  return out
}

/** The news half of the reason, from the claims behind the score. */
function newsPart(d: DecisionRow): string {
  if (!d.news.length || d.E === 0) return 'there was no recent news'
  const top = [...d.news].sort((a, b) => b.validity - a.validity)[0]
  const publishers = new Set(d.news.flatMap((c) => c.sources.map((s) => s.publisher)))
  const n = publishers.size
  return `${lowerFirst(countWord(n))} source${n === 1 ? '' : 's'} reported "${top.claim.replace(/\.$/, '')}"`
}

/** One sentence: why this happened. */
export function whySentence(d: DecisionRow, ticker: string): string {
  const research = `${ticker}'s price trend is ${trend(d.R)}`
  const news = newsPart(d)
  const lead = news[0].toUpperCase() + news.slice(1)
  if (d.action === 'hold') {
    const stop = checkLines(d.trace, ticker).find((c) => !c.ok)
    const why = stop ? lowerFirst(stop.text.replace(/^Held: /, '')) : 'nothing cleared the bar'
    return `${lead}, and ${research}. It held because ${why}.`
  }
  if (d.intent?.reason) return d.intent.reason
  const verb = d.action === 'buy' ? 'buy' : 'sell'
  const auto = d.intent?.route === 'execute'
  return `${lead}, and ${research}. Together they passed the ${verb} line, so the agent ${auto ? `placed a ${verb}` : `suggested a ${verb}`}.`
}

export type Outcome = {
  label: string
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'brand'
  detail?: string
}

/** Where the decision got to after it was made. */
export function outcomeOf(d: DecisionRow): Outcome {
  if (d.action === 'hold' || !d.intent) return { label: 'Held', tone: 'neutral', detail: 'No trade was made.' }
  const i = d.intent
  switch (i.state) {
    case 'created':
      return i.route === 'suggest'
        ? { label: 'Suggested', tone: 'brand', detail: 'Waiting for your approval in Approvals.' }
        : { label: 'Approved', tone: 'warning', detail: 'Approved; about to be sent to Base.' }
    case 'submitting':
    case 'submitted':
      return { label: 'Sending', tone: 'warning', detail: 'Being sent to Base.' }
    case 'confirmed':
      return { label: 'Completed', tone: 'success', detail: 'Completed on Base.' }
    case 'failed': {
      const err = errorFromTrace(i.trace)
      return { label: 'Failed', tone: 'danger', detail: err ? `${err.message} Next: ${err.next}.` : 'The trade didn\'t go through.' }
    }
    case 'rejected':
      return { label: 'Dismissed', tone: 'neutral', detail: 'You dismissed this suggestion.' }
    case 'expired':
      return { label: 'Expired', tone: 'neutral', detail: 'It expired before it was approved.' }
    default:
      return { label: i.state, tone: 'neutral' }
  }
}
