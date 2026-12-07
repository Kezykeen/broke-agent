import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Menu, X } from "lucide-react";
import { navLinks } from "../../data/landing";
import { cn } from "../../lib/cn";
import { Logo } from "../brand/Logo";
import { Button } from "../ui/Button";

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b bg-bg/80 backdrop-blur-xl transition-[border-color,box-shadow,background] duration-300",
        scrolled
          ? "border-border bg-bg/92 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.75)]"
          : "border-border/80",
      )}
    >
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-6">
        <a
          href="#top"
          aria-label="Broke-Agent home"
          className="transition-opacity duration-200 hover:opacity-90"
        >
          <Logo />
        </a>
        <nav
          className="hidden items-center gap-7 text-sm text-fg-soft md:flex"
          aria-label="Primary"
        >
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="py-1 transition-colors duration-200 hover:text-fg"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <Link
            to="/app"
            className="hidden text-sm text-fg-soft transition-colors hover:text-fg sm:inline"
          >
            Sign in
          </Link>
          <Link to="/app" className="hidden sm:inline-flex">
            <Button size="sm" className="group">
              Get started
              <ArrowRight
                className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden
              />
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="md:hidden"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </Button>
        </div>
      </div>
      {menuOpen && (
        <div className="animate-fade-in border-t border-border bg-surface px-5 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="text-sm text-fg transition-colors hover:text-brand"
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <Link to="/app" onClick={() => setMenuOpen(false)}>
              <Button className="w-full">Get started</Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
