import type { IntentState, OrderIntent } from '@broke-agent/contracts'

const TRANSITIONS: Record<IntentState, readonly IntentState[]> = {
  created: ['submitting', 'rejected', 'expired'],
  submitting: ['submitted', 'failed', 'rejected'],
  submitted: ['confirmed', 'failed', 'expired'],
  confirmed: [],
  failed: [],
  rejected: [],
  expired: [],
}

export function canTransition(from: IntentState, to: IntentState): boolean {
  return TRANSITIONS[from].includes(to)
}

export function transitionIntent(intent: OrderIntent, to: IntentState, note?: string): OrderIntent {
  if (!canTransition(intent.state, to)) {
    throw new Error(`invalid intent transition ${intent.state} → ${to}`)
  }
  const trace = note ? [...intent.trace, note] : [...intent.trace, `${intent.state}→${to}`]
  return { ...intent, state: to, trace }
}

/** Terminal states — no further execution. */
export function isTerminal(state: IntentState): boolean {
  return TRANSITIONS[state].length === 0
}
