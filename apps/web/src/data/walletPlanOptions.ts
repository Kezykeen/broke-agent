export const RISK_OPTIONS = [
  { value: 'conservative', label: 'Conservative' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'aggressive', label: 'Aggressive' },
] as const

export const AUTO_OPTIONS = [
  { value: 'advisor', label: 'Advisor' },
  { value: 'copilot', label: 'Copilot' },
  { value: 'autopilot', label: 'Autopilot' },
] as const

export const CAP_PRESETS = [100, 250, 500, 1000] as const
export const PERIOD_PRESETS = [7, 14, 30] as const
