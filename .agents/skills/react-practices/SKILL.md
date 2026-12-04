---
name: react-practices
description: >-
  Enforces standard React structure for this codebase: feature components,
  hooks, pure functions folder, data modules, and thin pages. Use when writing
  or refactoring React/TypeScript UI, adding features, splitting long files, or
  when the user asks for React best practices in this project.
---

# React practices (Broke-Agent)

Apply these rules whenever you add or change React code in this repo.

## Folder layout

```
src/
  pages/                 # Route-level composers only (thin)
  components/
    ui/                  # Design-system primitives (Button, Card, …)
    brand/               # Brand marks
    shared/              # Cross-feature reusable UI (LiveDot, CountUpValue)
    landing/             # Landing feature sections
    dashboard/           # Dashboard feature panels
  hooks/                 # Custom hooks (useX naming)
  functions/             # Pure helpers (no React, no JSX)
  data/                  # Static content, constants, typed records
  lib/                   # Low-level utilities (e.g. cn)
```

## Hard rules

1. **Pages stay thin** — `pages/*` only compose imports and hold top-level route state. No large JSX sections inline.
2. **One concern per file** — Prefer focused components (~50–250 lines). Split when a file mixes unrelated UI or exceeds ~300 lines.
3. **Pure logic → `functions/`** — Formatting, easing, math, and non-React helpers live here. No hooks, no JSX.
4. **Stateful reusable logic → `hooks/`** — Intersection observers, carousels, measured layout, etc.
5. **Static copy/config → `data/`** — Nav links, marketing copy, mock tables. Prefer serializable data; map icons/CTAs in components (`iconKey`, `ctaKind`).
6. **Feature folders** — Landing pieces under `components/landing/`, dashboard under `components/dashboard/`. Re-export via `index.ts` when helpful.
7. **Named exports** — Prefer `export function Component` over default exports.
8. **Hooks at top level** — Follow the Rules of Hooks; never call hooks conditionally.
9. **Accessibility** — Keep labels, roles, keyboard handlers, and `prefers-reduced-motion` when adding motion.
10. **Do not invent structure** — Extend the folders above; do not add parallel `utils/` or dump helpers into components.

## When adding a feature

1. Put content in `data/` if it is static.
2. Put pure transforms in `functions/`.
3. Put reusable state/effects in `hooks/`.
4. Build UI in the matching feature folder.
5. Wire it from a thin page or parent section.

## Anti-patterns

- 500+ line page files with nested section components defined in the same file
- JSX or Lucide icons stored inside `data/` records (use keys + local maps)
- Copying the same formatting/math into multiple components
- Putting feature-specific UI into `components/ui/`
- Default exports for app components

## Quick checklist

- [ ] Page is a composer
- [ ] New pure function is under `functions/`
- [ ] New hook is under `hooks/` and named `use…`
- [ ] Feature UI is under the right feature folder
- [ ] File stayed focused; no unrelated exports
