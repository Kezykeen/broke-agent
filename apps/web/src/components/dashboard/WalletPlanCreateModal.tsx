import type { Bucket } from '@broke-agent/contracts'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Modal } from '../ui/Modal'
import { PlanPolicyPicker } from './PlanPolicyPicker'
import { CAP_PRESETS, PERIOD_PRESETS } from '../../data/walletPlanOptions'
import { cn } from '../../lib/cn'

export type PlanDraft = {
  name: string
  risk: Bucket['risk']
  automation: Bucket['automation']
  capUsdc: string
  periodDays: string
}

export function WalletPlanCreateModal({
  open,
  draft,
  busy,
  onClose,
  onChange,
  onCreate,
}: {
  open: boolean
  draft: PlanDraft
  busy: boolean
  onClose: () => void
  onChange: (patch: Partial<PlanDraft>) => void
  onCreate: () => void
}) {
  const capNum = Number(draft.capUsdc) || 0
  const periodNum = Number(draft.periodDays) || 0
  const canSubmit = Boolean(draft.name.trim()) && !busy

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New plan"
      description="Creates a paused plan with draft spend. Set its stocks and mix on the plan page, then activate spend when you are ready to trade."
      dismissible={!busy}
      className="max-h-[min(94vh,860px)] max-w-2xl"
    >
      <div className="space-y-5">
        <label className="block space-y-1.5">
          <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
            Name
          </span>
          <Input
            value={draft.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="Growth sleeve"
            autoFocus
            disabled={busy}
          />
        </label>

        <PlanPolicyPicker
          risk={draft.risk}
          automation={draft.automation}
          disabled={busy}
          onRiskChange={(risk) => onChange({ risk })}
          onAutomationChange={(automation) => onChange({ automation })}
        />

        <div className="rounded-[10px] border border-border bg-surface-sunken/40 p-3.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
            Draft spend
          </p>
          <p className="mt-1 text-xs text-fg-soft">
            Stored on the plan. Activate spend on-chain when you want the agent
            to trade.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                USDC cap
              </span>
              <Input
                type="number"
                min={1}
                step={10}
                value={draft.capUsdc}
                onChange={(e) => onChange({ capUsdc: e.target.value })}
                disabled={busy}
                aria-label="Draft USDC cap"
              />
              <div className="flex flex-wrap gap-1.5">
                {CAP_PRESETS.map((n) => (
                  <Preset
                    key={n}
                    label={String(n)}
                    active={capNum === n}
                    disabled={busy}
                    onClick={() => onChange({ capUsdc: String(n) })}
                  />
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                Period (days)
              </span>
              <Input
                type="number"
                min={1}
                max={90}
                value={draft.periodDays}
                onChange={(e) => onChange({ periodDays: e.target.value })}
                disabled={busy}
                aria-label="Draft period days"
              />
              <div className="flex flex-wrap gap-1.5">
                {PERIOD_PRESETS.map((n) => (
                  <Preset
                    key={n}
                    label={`${n}d`}
                    active={periodNum === n}
                    disabled={busy}
                    onClick={() => onChange({ periodDays: String(n) })}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            loading={busy}
            disabled={!canSubmit}
            onClick={onCreate}
          >
            {busy ? 'Creating…' : 'Create plan'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function Preset({
  label,
  active,
  disabled,
  onClick,
}: {
  label: string
  active: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-[6px] border px-2.5 py-1 font-mono text-[11px] transition-colors disabled:opacity-40',
        active
          ? 'border-brand bg-brand-soft text-brand'
          : 'border-border bg-bg text-fg-soft hover:border-border-strong hover:text-fg',
      )}
    >
      {label}
    </button>
  )
}
