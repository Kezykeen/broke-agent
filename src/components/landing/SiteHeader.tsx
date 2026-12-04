import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { Logo } from '../brand/Logo'
import { Button } from '../ui/Button'
import { navLinks } from '../../data/landing'

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-6">
        <a href="#top" aria-label="Broke-Agent home">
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
              className="transition-colors hover:text-fg"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link
            to="/app"
            className="hidden text-sm text-fg-soft transition-colors hover:text-fg sm:inline"
          >
            Sign in
          </Link>
          <Link to="/app" className="hidden sm:inline-flex">
            <Button size="sm">
              Get started
              <ArrowRight className="size-3.5" aria-hidden />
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
                className="text-sm text-fg"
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
  )
}
