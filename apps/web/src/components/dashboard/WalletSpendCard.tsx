import { ShieldCheck } from "lucide-react";
import { Button } from "../ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/Card";
import { Input } from "../ui/Input";
import { SpendStatusBadge } from "./SpendStatusBadge";
import { CAP_PRESETS, PERIOD_PRESETS } from "../../data/walletPlanOptions";
import type { SpendLockReason } from "../../functions/spendLockReason";
import { cn } from "../../lib/cn";

export function WalletSpendCard({
  spend,
  spenderReady,
  capUsdc,
  periodDays,
  expiresLabel,
  busyKey,
  connected,
  planActive,
  readOnly = false,
  onCapChange,
  onPeriodChange,
  onRenew,
  onPause,
}: {
  spend: SpendLockReason;
  spenderReady: boolean;
  capUsdc: string;
  periodDays: string;
  expiresLabel: string | null;
  busyKey: string | null;
  connected: boolean;
  planActive: boolean;
  readOnly?: boolean;
  onCapChange: (value: string) => void;
  onPeriodChange: (value: string) => void;
  onRenew: () => void;
  onPause: () => void;
}) {
  const capNum = Number(capUsdc) || 0;
  const periodNum = Number(periodDays) || 0;
  const renewing = busyKey === "renew";
  const pausing = busyKey === "pause";

  return (
    <Card elevated className="h-full">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-sunken text-fg">
            <ShieldCheck className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle>Spend limit</CardTitle>
            <p className="mt-0.5 text-sm text-fg-soft">
              {readOnly
                ? "Ended plans keep their last cap for reference."
                : "Cap what the agent may spend this period."}
            </p>
          </div>
        </div>
        <SpendStatusBadge
          spend={spend}
          tone={spend.locked ? "danger" : "success"}
        />
      </CardHeader>
      <CardContent className="space-y-3 mt-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              USDC cap
            </span>
            <Input
              type="number"
              min={1}
              step={10}
              value={capUsdc}
              onChange={(e) => onCapChange(e.target.value)}
              aria-label="USDC cap"
              disabled={readOnly || renewing}
            />
            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                {CAP_PRESETS.map((n) => (
                  <PresetChip
                    key={n}
                    label={`${n}`}
                    active={capNum === n}
                    onClick={() => onCapChange(String(n))}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-wider text-fg-soft">
              Period (days)
            </span>
            <Input
              type="number"
              min={1}
              max={90}
              value={periodDays}
              onChange={(e) => onPeriodChange(e.target.value)}
              aria-label="Period in days"
              disabled={readOnly || renewing}
            />
            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                {PERIOD_PRESETS.map((n) => (
                  <PresetChip
                    key={n}
                    label={`${n}d`}
                    active={periodNum === n}
                    onClick={() => onPeriodChange(String(n))}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <p className="font-mono text-[11px] text-fg-disabled mt-4">
          {readOnly
            ? "Spend actions are disabled for ended plans."
            : !expiresLabel
              ? "No on-chain limit yet — renew to set expiry"
              : spend.locked
                ? `Locked · was set to expire ${expiresLabel}`
                : `Active until ${expiresLabel}`}
        </p>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              loading={renewing}
              disabled={!connected || !spenderReady || busyKey != null}
              onClick={onRenew}
            >
              {renewing ? "Confirm in wallet…" : "Renew limit"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={pausing}
              disabled={!planActive || busyKey != null}
              onClick={onPause}
            >
              {pausing
                ? "Pausing…"
                : planActive
                  ? "Pause spending"
                  : "Paused"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PresetChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-[6px] border px-2.5 py-1 font-mono text-[11px] transition-colors",
        active
          ? "border-brand bg-brand-soft text-brand"
          : "border-border bg-bg text-fg-soft hover:border-border-strong hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}
