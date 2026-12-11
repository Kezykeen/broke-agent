import type { Bucket } from '@broke-agent/contracts'

export type RiskOption = {
  value: Bucket['risk']
  label: string
  /** One line under the title while choosing. */
  summary: string
  /** What changes for the decision engine. */
  detail: string
  /** 0–1 visual intensity for the meter. */
  intensity: number
  stats: { label: string; value: string }[]
}

export type AutomationOption = {
  value: Bucket['automation']
  label: string
  summary: string
  detail: string
  stats: { label: string; value: string }[]
}

/**
 * Risk copy mirrors packages/decision engineConfig gates and size bands.
 * Keep in sync when ENGINE_VERSION thresholds change.
 */
export const RISK_OPTIONS: readonly RiskOption[] = [
  {
    value: 'conservative',
    label: 'Conservative',
    summary: 'Trades only on strong consensus.',
    detail:
      'Needs a high news gate before sizing. Keeps position changes small so the book moves slowly.',
    intensity: 0.28,
    stats: [
      { label: 'News gate', value: '85' },
      { label: 'Trade size', value: '5–25%' },
    ],
  },
  {
    value: 'balanced',
    label: 'Balanced',
    summary: 'Default sleeve for most books.',
    detail:
      'Splits weight between research and news. Sizes into opportunities without swinging the full book.',
    intensity: 0.55,
    stats: [
      { label: 'News gate', value: '75' },
      { label: 'Trade size', value: '10–50%' },
    ],
  },
  {
    value: 'aggressive',
    label: 'Aggressive',
    summary: 'Acts earlier on weaker signals.',
    detail:
      'Lower gate and higher news weight. Allows larger trades when conviction rises.',
    intensity: 0.88,
    stats: [
      { label: 'News gate', value: '65' },
      { label: 'Trade size', value: '15–75%' },
    ],
  },
] as const

export const AUTO_OPTIONS: readonly AutomationOption[] = [
  {
    value: 'advisor',
    label: 'Advisor',
    summary: 'Ideas only — you stay in control.',
    detail:
      'Scores and explanations land in Approvals. Nothing is routed for execution until you act elsewhere.',
    stats: [
      { label: 'Buys', value: 'Suggest' },
      { label: 'Sells', value: 'Suggest' },
    ],
  },
  {
    value: 'copilot',
    label: 'Copilot',
    summary: 'Agent proposes; you approve.',
    detail:
      'Intents appear in Approvals with a clear ask. One confirm sends the trade through your spend limit.',
    stats: [
      { label: 'Buys', value: 'Approve' },
      { label: 'Sells', value: 'Approve' },
    ],
  },
  {
    value: 'autopilot',
    label: 'Autopilot',
    summary: 'Agent can execute buys alone.',
    detail:
      'Qualified buys run under the live spend limit without waiting. Sells still respect your approval rules.',
    stats: [
      { label: 'Buys', value: 'Auto' },
      { label: 'Sells', value: 'Approve' },
    ],
  },
] as const

export const CAP_PRESETS = [100, 250, 500, 1000] as const
export const PERIOD_PRESETS = [7, 14, 30] as const
