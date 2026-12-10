# Workspace Agent Rules — Budget Tracker

These rules apply unconditionally across this repository. Before designing, creating, or editing any UI component, layout, or stylesheet, read and follow **[DESIGN.md](./DESIGN.md)** and **[PRODUCT.md](./PRODUCT.md)**.

## 1. Non-Negotiable Scope & Protected Surfaces
- **Do NOT modify the Info area** (`src/components/info/*`): The Info dashboard (`InfoHub.tsx`, `InfoPrimitives.tsx`, `InfoIllustrations.tsx`, `infoTypes.ts`, and `src/components/info/pages/*`) is excluded from redesign edits and serves as the **canonical visual reference** for our borderless pastel Bento cards, open editorial headers, pill controls, and flat-depth geometric SVG illustrations.
- **Do NOT modify the Analytics area** (`src/components/Analytics.tsx` and `src/components/analytics/*`): Analytics is excluded from the current redesign pass.
- **Shared Primitives Backwards Compatibility**: Any updates to `src/index.css` or `src/components/ui/*` (`Button`, `Card`, `Input`, `Select`, `SegmentedControl`, `Popover`, `Dialog`, `Badge`, `Table`) must preserve prop APIs and remain visually clean inside both `InfoArea` and `Analytics`.

## 2. Appearance & Design System Enforcement (`DESIGN.md`)
- **Bright Mode Only**: Both Desktop (`src/main.tsx`) and Mobile Quick Capture (`src/capture-main.tsx` / `src/components/MobileCaptureView.tsx`) must render in bright mode (`#FCFCFA` warm-porcelain canvas, `#F4F3EF` warm-stone tonal sheets, and `InfoHub` pastel Bento washes). Do not add a theme switcher or auto-toggle `.dark`.
- **Typography**: Use `Manrope` (`--font-sans`) and `JetBrains Mono` (`--font-mono`). Never use `Inter` or other overused AI default fonts. Apply `tabular-nums` to all monetary amounts, dates, counts, and rates. Never render functional UI text below `11px`.
- **Tonal Layering Over Wireframe Borders**: Never nest cards inside cards. Prefer borderless `rounded-3xl` (`24px`) pastel washes for focal heroes/callouts and borderless `rounded-3xl` warm-stone (`#F4F3EF`) sheets for ledgers and lists. Never use `border-l-4` or one-sided inset stripes on rounded boxes, and never place decorative icon-in-a-square tiles beside card titles.
- **Date-Grouped Editorial Row Feeds**: Use responsive date-grouped (or estimate-grouped) row feeds rather than wide `min-w-[1160px]` multi-column CRUD tables. Show only assigned metadata pills at rest; reveal unassigned `+ Category` / `+ Project` triggers, multi-select checkboxes (when selection is empty), and secondary row actions on hover/focus-within.
- **Contrast Gate**: Ensure `>= 4.5:1` WCAG AA contrast on all text. On light/pastel surfaces, use `-700` / `-800` semantic text shades (e.g., `text-emerald-700` / `text-emerald-800`, never `text-emerald-600`) and `text-foreground/75` (never neutral gray `text-muted-foreground`) on colored cards.

## 3. Installed Design Skills Usage (`.agents/skills/`)
Two design skills are installed in `.agents/skills/`:
1. **`impeccable` (`.agents/skills/impeccable/SKILL.md`)**:
   - Always operate in **`Operate` mode** (`.agents/skills/impeccable/reference/mode-operate.md`), honoring Apple HIG conventions (`.agents/skills/impeccable/reference/ios.md`) and `craft-floor.md`.
   - Run `npx impeccable detect src/` and scan the live rendered Vite server (`npx impeccable detect http://localhost:<PORT>`) to verify zero anti-slop or accessibility regressions on every touched view.
2. **`design-taste-frontend` / Taste Skill (`.agents/skills/design-taste-frontend/SKILL.md`)**:
   - **Scoped strictly to local UI craft**: Apply its rules for **two container levels max / zero card-in-card** (`references/cards.md`), **plain factual microcopy free of AI copy-tells** (`references/copy-tells.md`), **exponential ease-out micro-interactions (`cubic-bezier(0.22, 1, 0.36, 1)`) with zero bounce or scroll-jacking** (`references/motion.md`), and **equal left/right content edges**.
   - **Explicit Override**: Because Budget Tracker is a local-first operational finance app (not a marketing landing page), **NEVER** apply Taste Skill's `100vh` one-section-per-screen layout rule, stock photography requirements, WebGL shaders, or external URL/photo fetching scripts.
