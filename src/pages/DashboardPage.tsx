import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import {
  OverviewPanel,
  PlaceholderPanel,
  Sidebar,
} from "../components/dashboard";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { initialPriorities } from "../data/dashboard";
import { analyticsChildren, navMain } from "../data/dashboardNav";

export function DashboardPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(true);
  const [active, setActive] = useState("overview");
  const [priorities, setPriorities] = useState(initialPriorities);

  const title = useMemo(() => {
    const all = [
      ...navMain,
      ...analyticsChildren.map((c) => ({ id: c.id, label: c.label })),
    ];
    return all.find((n) => n.id === active)?.label ?? "Overview";
  }, [active]);

  function togglePriority(id: string) {
    setPriorities((prev) =>
      prev.map((p) => (p.id === id ? { ...p, done: !p.done } : p)),
    );
  }

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-border bg-surface px-3 py-4 lg:block">
          <Sidebar
            active={active}
            setActive={setActive}
            analyticsOpen={analyticsOpen}
            setAnalyticsOpen={setAnalyticsOpen}
          />
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute inset-0 animate-fade-in bg-black/60"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 w-[min(100%,288px)] animate-fade-up border-r border-border bg-surface px-3 py-4 shadow-panel">
              <div className="mb-2 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Close navigation"
                  onClick={() => setSidebarOpen(false)}
                >
                  <X className="size-4" />
                </Button>
              </div>
              <Sidebar
                active={active}
                setActive={setActive}
                analyticsOpen={analyticsOpen}
                setAnalyticsOpen={setAnalyticsOpen}
                onNavigate={() => setSidebarOpen(false)}
              />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-bg/85 px-4 py-3 backdrop-blur-xl sm:px-6">
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              aria-label="Open navigation"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="size-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[11px] uppercase tracking-wider text-fg-soft">
                App · Base
              </p>
            </div>
            <Badge tone="chain" className="hidden sm:inline-flex">
              0x7a…c2f1
            </Badge>
            <Link to="/">
              <Button
                variant="ghost"
                size="sm"
                className="hidden sm:inline-flex"
              >
                Home
              </Button>
            </Link>
          </header>

          <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 sm:py-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h1 className="animate-fade-up text-3xl font-semibold tracking-tight sm:text-4xl">
                {title}
              </h1>
              <p className="animate-fade-up delay-100 font-mono text-[11px] text-fg-disabled">
                Every trade has a reason
              </p>
            </div>
            <div className="mt-7">
              {active === "overview" ? (
                <OverviewPanel
                  priorities={priorities}
                  togglePriority={togglePriority}
                />
              ) : (
                <PlaceholderPanel title={title} />
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
