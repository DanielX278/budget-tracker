---
name: Budget Tracker Design System
description: The Calm Pastel Ledger — Apple HIG operational clarity fused with InfoHub's borderless pastel Bento surfaces and editorial row feeds.
colors:
  canvas-porcelain: "#FCFCFA"
  surface-stone: "#F4F3EF"
  surface-stone-hover: "#ECEAE4"
  surface-elevated: "#FFFFFF"
  ink-primary: "#16181D"
  ink-secondary: "#4A4F59"
  ink-muted: "#686E7A"
  border-hairline: "#E4E2DC"
  action-primary: "#16181D"
  action-primary-hover: "#2A2E37"
  wash-emerald: "#ECFDF5"
  wash-sky: "#F0F9FF"
  wash-amber: "#FFFBEB"
  wash-violet: "#F5F3FF"
  wash-teal: "#F0FDFA"
  wash-rose: "#FFF1F2"
  semantic-revenue: "#047857"
  semantic-sky: "#0369A1"
  semantic-warning: "#B45309"
  semantic-expense: "#BE123C"
  semantic-violet: "#6D28D9"
  semantic-teal: "#0F766E"
typography:
  display:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "2.375rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "-0.005em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.action-primary}"
    textColor: "{colors.surface-elevated}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 18px"
  button-primary-hover:
    backgroundColor: "{colors.action-primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-stone}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-stone-hover}"
  card-tonal-sheet:
    backgroundColor: "{colors.surface-stone}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  card-bento-emerald:
    backgroundColor: "{colors.wash-emerald}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.2xl}"
    padding: "28px"
  card-bento-sky:
    backgroundColor: "{colors.wash-sky}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.2xl}"
    padding: "28px"
  card-bento-amber:
    backgroundColor: "{colors.wash-amber}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  input-pill:
    backgroundColor: "{colors.surface-stone}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
---

# Budget Tracker Design System

## Overview

**Creative North Star: *The Calm Pastel Ledger***

Budget Tracker rejects generic `shadcn/ui` SaaS dashboard clichés—no sterile `0`-chroma white boxes inside `1px` gray borders, no `Inter`-everywhere typography, no tiny rounded-square icon tiles next to every heading, and no `1160px`-wide spreadsheet tables stuffed with redundant colored badges.

Instead, the visual language extends the handcrafted DNA established in `src/components/info/InfoHub.tsx` and `InfoPrimitives.tsx`, disciplined for daily financial operations through **Apple Human Interface Guidelines** (*Clarity, Deference, Depth*), **Impeccable (`Operate` mode)**, and **Taste Skill**'s UI/copy/motion craft:

1. **Open Editorial Canvas**: Pages open directly on a crisp warm-porcelain ground (`#FCFCFA`) with unboxed, confident typography—never trapped inside a header card.
2. **Focal Pastel Bento + Quiet Tonal Sheets**: Soft, borderless `24px` (`rounded-3xl`) pastel surface washes (Sky, Emerald, Amber, Violet, Teal, Rose) highlight top-level hero states, the Cashflow Bridge, and active review queues. Dense ledgers, breakdowns, and project items rest on quiet, borderless warm-stone sheets (`#F4F3EF`) so color carries true financial signal rather than decoration.
3. **Date-Grouped Editorial Row Feeds**: Traditional 9-column wireframe tables are replaced by calm, date-grouped (or estimate-grouped) rows inspired by Copilot Money, Linear, and Things 3—showing only assigned metadata pills at rest and revealing secondary actions and empty `+ Category` / `+ Project` triggers progressively on hover/focus.
4. **Bright Mode First**: Every surface across Desktop, Dialogs, and the Mobile Quick Capture PWA is tuned exclusively for a luminous, high-contrast bright appearance.

---

## Colors

### Ground & Tonal Neutrals (Non-Zero Warm Chroma)
Pure cold `0`-chroma grays feel sterile and mechanical; thick beige/cream triggers AI-editorial clichés. Our neutrals carry a subtle warm mineral undertone so pastel washes pop crisply while tonal sheets separate from the page **without `1px` borders or resting shadows**:

| Token | Hex | OKLCH Equivalent | Role |
|---|---|---|---|
| `canvas-porcelain` (`--background`) | `#FCFCFA` | `oklch(0.993 0.003 95)` | Main app canvas & modal elevated fields |
| `surface-stone` (`--card`, `--muted`) | `#F4F3EF` | `oklch(0.966 0.006 90)` | Quiet borderless ledger sheets, resting inputs, pill tracks |
| `surface-stone-hover` (`--accent`) | `#ECEAE4` | `oklch(0.942 0.008 88)` | Row hover states & secondary button hover |
| `surface-elevated` (`--popover`) | `#FFFFFF` | `oklch(1 0 0)` | Floating popovers, active segmented pills, inner raised rows on tinted sheets |
| `border-hairline` (`--border`) | `#E4E2DC` | `oklch(0.915 0.008 88)` | Ultra-subtle row dividers (`border-border/50`) and popover edges only |
| `ink-primary` (`--foreground`, `--primary`) | `#16181D` | `oklch(0.205 0.014 265)` | Headlines, primary figures, primary pill buttons |
| `ink-secondary` | `#4A4F59` | `oklch(0.425 0.016 262)` | Supporting descriptions on neutral surfaces |
| `ink-muted` (`--muted-foreground`) | `#686E7A` | `oklch(0.540 0.016 262)` | Metadata, dates, inactive nav labels (`>= 4.8:1` on `#FCFCFA` and `#F4F3EF`) |

### Pastel Bento Surface Washes (Derived from `InfoHub`)
Used **borderlessly** (`border-0`, `shadow-none`) for top-level focal cards, callout strips, and modal highlights. On colored washes, secondary copy **must** use `text-foreground/75` or deep hue-tinted ink—**never** neutral gray `text-muted-foreground` (prevents muddy low-contrast gray-on-color slop).

| Theme | Surface Wash | Active Pill / Solid Accent | Accessible Semantic Text (`>= 4.5:1` WCAG AA) | Primary Domain Role |
|---|---|---|---|---|
| **Sky** | `bg-sky-50/90` (`#F0F9FF`) | `bg-sky-700 text-white` | `text-sky-800` / `text-sky-700` (`#0369A1`) | Current Cash hero, Phone Sync, Spending Estimates |
| **Emerald** | `bg-emerald-50/90` (`#ECFDF5`) | `bg-emerald-700 text-white` | `text-emerald-800` / `text-emerald-700` (`#047857`) | Positive Projected Cash, Revenues, Settled/Live status |
| **Rose** | `bg-rose-50/90` (`#FFF1F2`) | `bg-rose-700 text-white` | `text-rose-800` / `text-rose-700` (`#BE123C`) | Negative Projected Cash, Overdue/Over-budget alerts, Outflows |
| **Amber** | `bg-amber-50/90` (`#FFFBEB`) | `bg-amber-700 text-white` | `text-amber-800` / `text-amber-700` (`#B45309`) | Needs Review queue, Investments, Vault conflict notices, `>=85%` budget warning |
| **Violet** | `bg-violet-50/90` (`#F5F3FF`) | `bg-violet-700 text-white` | `text-violet-800` / `text-violet-700` (`#6D28D9`) | Smart Rules / Recurring match suggestions, Wishlists |
| **Teal** | `bg-teal-50/90` (`#F0FDFA`) | `bg-teal-700 text-white` | `text-teal-800` / `text-teal-700` (`#0F766E`) | Local Vault / Backups, Prorated Revenue Estimates |

> **Contrast Rule (Hard Gate)**: Never use `text-emerald-600`, `text-amber-600`, or `text-sky-600` for small text on `#FCFCFA`, `#F4F3EF`, or `-50` pastel washes (`emerald-600` only reaches `3.5:1`). Always use `-700` or `-800` shades (`>= 4.8:1`) so every number and status passes WCAG AA. Never use purple-to-blue or neon gradients.

---

## Typography

### Families
- **Primary Sans (`--font-sans`)**: **`Manrope`** (`400`, `500`, `600`, `700`) — warm geometric-humanist construction with wide, open apertures on numerals (`0 1 2 3 4 5 6 7 8 9`), friendly editorial curves that harmonize directly with `InfoHub`, and zero AI `overused-font` footprint.
- **Technical Mono (`--font-mono`)**: **`JetBrains Mono`** (`400`, `500`) — strictly for 3-letter ISO currency tickers (`CHF`, `EUR`), inline math formulas (`120+45.50`), keyboard shortcuts, and file/vault paths. Never used as decorative "tech" styling.

### Role Scale & Hierarchy
- **Page Display (`h1`)**: `32px–38px` (`text-3xl sm:text-[38px]`), weight `600`, tracking `-0.03em`, line-height `1.1`, `text-wrap: balance`.
- **Hero Metric Figure**: `32px–40px` (`text-3xl sm:text-[40px]`), weight `600`, tracking `-0.03em`, `tabular-nums`, line-height `1.08`.
- **Section Heading (`h2`)**: `20px–22px` (`text-xl sm:text-[22px]`), weight `600`, tracking `-0.02em`, line-height `1.25`. Every major page region uses a real `<h2>` (never skip `<h1>` -> `<h3>`).
- **Group / Card Title (`h3`)**: `16px–17px` (`text-[17px]`), weight `600`, tracking `-0.015em`.
- **Date Group Subheader**: `12.5px–13px` (`text-[13px]`), weight `600`, `text-muted-foreground`, clean sentence or title case (`Today · Thu 10 Dec`)—no wide-tracked uppercase screamers.
- **Body & Ledger Row Title**: `15px` (`text-[15px]`), weight `500` for transaction/item descriptions, `400` for running prose (`line-height: 1.6`, `text-wrap: pretty`, max measure `65ch`).
- **Chips, Controls & Metadata**: `12px–13.5px` (`text-xs` to `text-[13.5px]`), weight `500`.
- **Legibility Floor (Hard Gate)**: **Never set any functional UI text below `11px`** (no `text-[10px]` or `text-[9px]` anywhere).
- **Numeric Discipline**: Every currency amount, percentage, exchange rate, count badge, and date **must** carry `tabular-nums` (`font-variant-numeric: tabular-nums`).

---

## Layout

### Container & Edge Alignment
- Desktop views align to a single consistent centered container (`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8`) with equal left and right content edges and generous vertical section rhythm (`space-y-8` to `space-y-10`).
- **Heading Rhythm**: Space above a section heading always exceeds the space between the heading and the sheet/content it introduces (`pt-4` / `space-y-8` between sections vs. `space-y-3` inside a section header).
- **Zero Eyebrow Kickers**: Never stack small uppercase eyebrow labels above page `<h1>` or section `<h2>` headings; let the heading and a concise subtitle speak directly.

### Airy Desktop App Chrome
- **No full-bleed `border-b` bar**: The sticky top header sits cleanly over `bg-background/85 backdrop-blur-md` with soft vertical padding (`py-3`).
- **Three balanced zones**:
  1. **Left**: Compact wordmark on Dashboard/Info; on sub-pages (`Transactions`, `Projects`, `Accounts`, `Analytics`), transitions into a tactile **`CashSummary` capsule** (`Current` + `Projected` + semantic delta dot/pill).
  2. **Center**: Apple-HIG **Floating Pill Navigation Capsule** (`rounded-full bg-surface-stone p-1`) housing `Dashboard`, `Transactions`, `Projects`, `Analytics`, `Accounts`. Active view receives an elevated crisp white pill (`bg-white text-foreground shadow-xs`) or ink pill.
  3. **Right**: Quiet utility cluster — live sync / paired phone dot indicator (`h-2 w-2 rounded-full` + concise label), `Info` trigger, and `Settings` trigger.
- **Quiet Footer**: Minimal single-line status bar with local Vault / IndexedDB indicator on the left and a pill FX mode switcher (`Live Rates` / `Fixed Rates`) on the right.

### Mobile Quick Capture Layout (`max-w-md`)
- Respects iOS/Android safe-area insets (`env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`).
- Every tappable control meets the **Apple HIG `44×44px` minimum touch target** requirement.
- Top Sky-washed borderless Bento balance card (masked `•••••` by default for public privacy) with horizontal scrollable account selector pills, followed by two thumb-friendly hero squircle actions (`Snap Receipt` in solid ink + `Paste` in warm-stone), a clean rounded composer bar, and a borderless warm-stone activity feed.

---

## Elevation & Depth

- **Tonal Layering Over Borders**: Declare elevation **once**. Standard cards and ledger sheets use background luminance/tint contrast (`#F4F3EF` warm-stone or pastel `-50` washes against `#FCFCFA` porcelain) with **zero border** (`border-0`) and **zero drop shadow** (`shadow-none`).
- **Raised Interactive Islands**: Inside a `#F4F3EF` warm-stone container (such as segmented control active thumbs, or hovered/selected rows), `#FFFFFF` (`bg-white`) provides an instant tactile step upward without nested gray outlines.
- **Floating Overlays Only**: Reserve diffused neutral elevation (`shadow-[0_10px_30px_-10px_rgba(22,24,29,0.12)]` + `1px` `border-border/70`) strictly for transient layers that float above the canvas: `Popover`, `SelectContent`, `DialogContent`, `QuickCalcOverlay`, and the floating `BulkActionBar`.
- **No Nested Cards**: Never place bordered cards inside cards (`card > card`). Group related rows inside a single tonal sheet using spacing (`space-y-1`) or hairline dividers (`divide-y divide-border/45`).

---

## Shapes

- **`rounded-3xl` (`24px`)**: Hero Bento cards, primary tonal ledger sheets, project envelopes, and desktop modal dialogs (`DialogContent`).
- **`rounded-2xl` (`16px`)**: Mobile Quick Capture cards, inline smart-match banners, onboarding/settings callout bands, and code/formula blocks.
- **`rounded-xl` (`12px`)**: Individual interactive rows on hover/selection inside a sheet, form inputs (`Input`, `SelectTrigger`, `MathInput`), and popover menus.
- **`rounded-full` (`9999px`)**: All primary/secondary action buttons, navigation switcher capsules, filter preset pills, category/project/account inline chips, search bars, and `PaidStatusToggle` circles.
- **Banned Shapes**: Never use `border-l-4` or one-sided inset accent bars on rounded containers (`side-tab` / `border-accent-on-rounded` anti-patterns). Use full background tints or leading status dots (`h-2 w-2 rounded-full`) instead.

---

## Components

### 1. Focal Pastel Bento Cards & Visual Cashflow Bridge (Dashboard)
- Top asymmetric Bento hero pairs **Current Cash** (`wash-sky`) and **Projected Cash** (`wash-emerald` when `>= 0`, `wash-rose` when `< 0`), eliminating decorative icon-in-a-square header tiles.
- **Signature Visual Move — The Horizon Cashflow Bridge**: Directly integrates a proportional horizontal stacked bridge bar visualizing `Starting Cash` + `Incoming Revenues` vs. `Outgoing Commitments & Estimates` = `Projected Cash`, turning abstract forecast math into an immediate spatial read.
- **Needs Review Callout**: Renders as a high-signal `wash-amber` Bento strip with `Confirm All` and inline match resolution **only when unverified items exist (`> 0`)**; collapses cleanly when empty so zero-inbox feels rewarding and uncluttered.
- **Cash Flow Breakdown**: Replaces 9 nested red/green bordered boxes with a single calm warm-stone sheet divided into *Incoming* and *Commitments*, where each expandable line shows a clean semantic dot, category label, proportional micro-bar, and right-aligned tabular figure.

### 2. Date-Grouped Editorial Row Feed (Transactions, Projects, Accounts)
- **Zero `1160px` Horizontal Scroll**: Rows flow responsively within the standard container.
- **Date Group Headers** (Transactions): Quiet subheaders (`Today`, `Yesterday`, `Mon 14 Dec`, `Upcoming · Jan 2027`) with the group's net cashflow sum on the right replace the dedicated `Date` column.
- **Row Anatomy at Rest**:
  - **Leading**: `PaidStatusToggle` (circular check/ring). Multi-select `Checkbox` stays hidden at rest and fades in on row hover—or stays visible across all rows whenever `selectedTxIds.size > 0` so Shift-click range selection works effortlessly.
  - **Primary**: Transaction/item description (`15px` medium) + subtle recurring (`↻`) or source indicator when relevant.
  - **Inline Metadata Pills**: Only *assigned* `Category` and `Project › Estimate` soft rounded-full pills appear at rest (1-click inline `Popover` editors). Unassigned `+ Category` and `+ Project` ghost pills appear softly on row hover/focus only.
  - **Trailing**: Bold `tabular-nums` amount (`+4,200.00 CHF` in `text-emerald-700`, expenses in crisp `text-foreground` or `text-rose-700` when overdue, neutral transfers in `text-muted-foreground`) stacked or paired with a subtle clickable `Account` label (`Revolut`, `Checking → Savings`)—eliminating loud rectangular `Expense` / `Revenue` `TypeBadge`s.
  - **Progressive Row Actions**: Secondary icon actions (`Repeat`, `Edit`, `Hide`, `Delete`) reveal smoothly on row hover / keyboard `focus-within`, while primary verification (`✓ Confirm` on Needs Review rows) remains visible at rest.
  - **Smart Match Sub-Strips**: `FutureMatchBanner`, `RecurringMatchBanner`, `ProjectItemMatchBanner`, and `ProjectSuggestionBanner` render as borderless pastel pill strips tucked cleanly beneath the description inside the row.

### 3. Project & Wishlist Envelopes
- Active Projects and Wishlists render as clean borderless `rounded-3xl` sheets (Wishlists receive a subtle `wash-violet` / `wash-rose` header accent).
- Replaces the 3 nested `Total / Paid / Unpaid` boxes with a unified inline header summary + smooth **Paid vs. Remaining** progress bar and locked-plan delta chip.
- **Estimate Budget Rows**: Preserve the horizontal fill wash (`.estimate-progress-row` / `.estimate-progress-row-dual`) inside rounded borderless group headers without `inset 3px` left border bars, using leading status dots + full row tint washes instead.

### 4. Dialogs, Forms & Onboarding
- Modals (`DialogContent`) adopt `SettingsDialog.tsx`'s spacious `rounded-3xl` (`p-6 sm:p-8`) layout with quiet `bg-surface-stone` borderless inputs (`rounded-xl`, crisp focus ring on `bg-white`), pill footer buttons (`rounded-full`), and pastel summary strips.
- **Spot Illustrations**: `OnboardingDialog`, empty states (empty Transactions, empty Projects, all-caught-up Review), and Mobile Pairing use bespoke geometric flat-depth SVG artwork matching `src/components/info/InfoIllustrations.tsx`.

### 5. Motion & Micro-Interactions
- **Curves**: Smooth exponential deceleration `cubic-bezier(0.22, 1, 0.36, 1)` (`150ms–220ms` hover/panel transitions, `90ms` active press `scale-[0.985]`). **Zero overshoot/bounce curves.**
- **Restraint**: Linked interactive Bento cards lift `-1px` to `-2px` on fine-pointer hover; no scroll-triggered fade-ins, no decorative pulsing dots (pulse is reserved strictly for active live voice recording or genuinely overdue unpaid items), and full `@media (prefers-reduced-motion: reduce)` support.

---

## Do's and Don'ts

### Do
- **Do** use borderless tonal contrast (`#F4F3EF` warm-stone and `-50` pastel washes on `#FCFCFA` porcelain) to define regions without `1px` borders.
- **Do** enforce `tabular-nums` on every number, date, percentage, and currency amount.
- **Do** keep functional UI text at `>= 11px` (`>= 12px` preferred for chips/meta, `15px` for row titles and body copy) and verify `>= 4.5:1` contrast (`-700`/`-800` semantic inks).
- **Do** maintain strict semantic heading order (`h1` -> `h2` -> `h3`) on every screen and dialog.
- **Do** write direct, factual UI microcopy ("3 receipts need review", "Reconcile Balances") free of AI puffery ("seamless", "effortless", "supercharge", "at your fingertips").

### Don't
- **Don't** nest cards inside cards (`card > bordered box > card`).
- **Don't** place Lucide icons inside decorative colored rounded-square tiles next to section or card headings.
- **Don't** use `Inter`, `Plus Jakarta Sans`, `Geist`, `Roboto`, or `Space Grotesk`, and don't introduce decorative serif headings on operational screens.
- **Don't** render dashed `+ Project` or `+ Category` boxes or 4 action icons at rest across every row of a list; reveal unassigned triggers and secondary actions on hover/focus.
- **Don't** use `border-l-4` or inset side-stripe shadows on rounded elements, gradient text, glowing colored shadows, or bounce easing.
- **Don't** touch `src/components/info/*` or `src/components/Analytics.tsx` / `src/components/analytics/*` during this redesign, and **don't** apply marketing-site stock photography or `100vh` section rules to operational app views.
