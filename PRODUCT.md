# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Individuals managing multi-currency daily spending, recurring commitments, and multi-item project or travel budgets (CHF, EUR, USD, GBP, and more) across desktop and phone who want an immediate, private answer to: *"What liquid cash do I have right now, and where will I actually land in 1–24 months after every planned bill, prorated daily estimate, and project buffer?"*

## Product Purpose

Budget Tracker is a local-first personal finance and forward-looking cashflow projection app. Success means fast daily capture (under three seconds on mobile or via receipt/email import), effortless review and reconciliation on desktop, and accurate forward projections without connecting bank credentials to third-party cloud servers.

## Positioning

Unlike cloud-hosted aggregators that look backward at past spending and require bank logins, Budget Tracker runs an entire SQLite database locally in the browser (IndexedDB + optional auto-saved disk Vault folder), syncs captures directly from a paired Mobile Quick Capture PWA over encrypted WebRTC P2P or shared folder/Todoist inbox, and computes forward cashflow across one-off planned items, recurring schedules, daily prorated estimates, and nested project estimate envelopes with emergency buffers.

## Operating Context

- **Desktop App (`src/components/DesktopApp.tsx`)**: Daily/weekly review, forward cashflow forecasting (`1mo`–`24mo` or target date), transaction triage and smart matching (merging with planned items, recurring rules, or project estimates), multi-currency account balance reconciliation, and project/wishlist planning.
- **Mobile Quick Capture PWA (`capture.html` / `src/components/MobileCaptureView.tsx`)**: Used one-handed on the go in public (balances masked `•••••` by default) to snap receipt photos, paste screenshots, dictate voice notes, or share `.pdf` / `.eml` receipts from iOS Shortcuts, Android MacroDroid, and OS Share Sheets.

## Capabilities and Constraints

- Local SQLite (`sql.js` WASM) persisted in IndexedDB with optional File System Access API disk Vault auto-save (`vault/budget.sqlite` + `inbox/`).
- Multi-currency conversion using live daily ECB rates with seamless offline fixed-rate fallback.
- Local keyword categorizer and Tesseract.js OCR first; optional user-supplied Gemini API key for AI receipt vision and smart categorization.
- **Bright Mode Constraint**: Both Desktop and Mobile Quick Capture currently target bright mode exclusively (no dark-mode switcher or auto-dark toggle).
- **Protected Redesign Exclusions**: `src/components/info/*` (the canonical visual reference) and `src/components/Analytics.tsx` / `src/components/analytics/*` are excluded from redesign edits in the current pass.

## Brand Commitments

- Reference visual benchmark: `src/components/info/InfoHub.tsx` and `InfoPrimitives.tsx` (open editorial headers, borderless pastel `rounded-3xl` Bento cards, pill controls, status dots, and geometric flat-depth SVG spot illustrations in `InfoIllustrations.tsx`), disciplined for dense data screens via Apple Human Interface Guidelines.

## Product Principles

1. **Forward clarity over backward guilt**: Always connect today's cash balance directly to future commitments and projected runway.
2. **Local ownership by default**: Financial data lives on the user's own device and folder—never behind a mandatory account wall.
3. **Progressive density**: Keep resting screens calm and scannable; surface review queues, smart-match suggestions, and secondary row controls only when actionable or hovered.
4. **Zero-friction capture, deliberate verification**: Make mobile and receipt capture instant and forgiving, then give desktop clear 1-click confirmation and merge tools.
