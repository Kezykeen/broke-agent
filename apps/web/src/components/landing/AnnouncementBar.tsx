import { useState } from "react";
import { X } from "lucide-react";
import { Badge } from "../ui/Badge";

export function AnnouncementBar() {
  const [announceOpen, setAnnounceOpen] = useState(true);

  if (announceOpen) return null;

  return (
    <div className="animate-fade-in border-b border-border bg-surface">
      <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-2.5 sm:px-6">
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-soft">
          <Badge tone="chain">Base</Badge>
          <span>
            Now in open beta on Base — research companies and trade inside your
            limits.
          </span>
          <a
            href="#flow"
            className="font-medium text-brand transition-colors hover:text-brand-strong"
          >
            See how it works →
          </a>
        </p>
        <button
          type="button"
          aria-label="Dismiss announcement"
          onClick={() => setAnnounceOpen(false)}
          className="grid size-7 shrink-0 place-items-center rounded-[6px] border border-border text-fg-soft transition-colors hover:bg-surface-raised hover:text-fg"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
