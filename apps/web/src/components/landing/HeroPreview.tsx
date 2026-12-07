import type { CSSProperties } from "react";
import { heroApproval, heroWatchlist } from "../../data/landing";
import { LiveDot } from "../shared/LiveDot";
import { cn } from "../../lib/cn";

function Spark({
  points,
  up,
  delayMs,
}: {
  points: number[];
  up: boolean;
  delayMs: number;
}) {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(max - min, 1);
  const w = 72;
  const h = 22;
  const d = points
    .map((value, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((value - min) / span) * (h - 2) - 1;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="hero-spark shrink-0"
      style={{ "--spark-delay": `${delayMs}ms` } as CSSProperties}
      aria-hidden
    >
      <path
        d={d}
        pathLength={1}
        fill="none"
        stroke={up ? "var(--brand)" : "var(--mono)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={up ? 0.9 : 0.5}
      />
    </svg>
  );
}

export function HeroPreview() {
  return (
    <div
      className="hero-preview overflow-hidden rounded-[14px] border border-border-strong/80 bg-surface/92 shadow-md backdrop-blur-md"
      aria-label="Live approval preview"
      style={{ "--hero-delay": "380ms" } as CSSProperties}
    >
      <div className="flex items-center gap-3 border-b border-border bg-surface-sunken/90 px-4 py-2.5">
        <LiveDot label="Approvals" />
        <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.14em] text-fg-disabled">
          Base · live
        </span>
      </div>

      <div className="border-b border-border px-4 py-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-disabled">
          Watching
        </p>
        <ul className="hero-preview-watch mt-2.5 space-y-1">
          {heroWatchlist.map((row, i) => (
            <li
              key={row.symbol}
              className="hero-preview-row flex items-center gap-3 rounded-md px-2.5 py-1.5"
              style={
                {
                  "--row-delay": `${520 + i * 90}ms`,
                  "--tick-delay": `${2.4 + i * 2.8}s`,
                } as CSSProperties
              }
            >
              <span className="w-12 font-mono text-[12px] font-medium text-fg">
                {row.symbol}
              </span>
              <span className="hero-preview-price w-[4.5rem] font-mono text-[12px] tabular-nums text-fg-soft">
                {row.price}
              </span>
              <span
                className={cn(
                  "hero-preview-change w-14 font-mono text-[11px] tabular-nums",
                  row.up ? "text-brand" : "text-fg-disabled",
                )}
              >
                {row.change}
              </span>
              <span className="ml-auto">
                <Spark points={row.spark} up={row.up} delayMs={640 + i * 90} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div
        className="hero-preview-approval bg-brand-softest/40 px-4 py-4"
        style={{ "--approval-delay": "1180ms" } as CSSProperties}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-brand">
            Awaiting your approval
          </p>
          <span className="hero-preview-side rounded-md border border-brand/30 bg-bg/40 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-brand">
            {heroApproval.side}
          </span>
        </div>
        <p className="mt-2 font-mono text-sm text-fg">
          {heroApproval.symbol}
          <span className="text-fg-disabled"> · </span>
          {heroApproval.size}
        </p>
        <p className="mt-1 text-[13px] text-fg-soft">{heroApproval.reason}</p>
        <p className="mt-3 font-mono text-[11px] text-fg-disabled">
          {heroApproval.guard}
        </p>
        <div className="mt-4 flex gap-2" aria-hidden>
          <span className="hero-preview-approve inline-flex h-8 items-center rounded-[8px] bg-brand px-3 font-mono text-[11px] font-medium text-on-brand">
            Approve
          </span>
          <span className="inline-flex h-8 items-center rounded-[8px] border border-border bg-surface-sunken px-3 font-mono text-[11px] text-fg-soft">
            Dismiss
          </span>
        </div>
      </div>
    </div>
  );
}
