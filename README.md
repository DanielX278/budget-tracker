# Budget Tracker

A local-first, multi-currency personal finance & cashflow projection app powered by React, Vite, and in-browser SQLite (`sql.js` persisted in IndexedDB).

## Features
- **Configurable Base Currency & 31+ Currencies:** Choose any base currency (`CHF`, `EUR`, `USD`, `GBP`, etc.) with live ECB rates (via Frankfurter) or fixed offline rates.
- **Zero-Server Storage & Full Backups:** Everything stays inside your browser's SQLite database (IndexedDB), with 1-click JSON backups (with optional API token inclusion), SQLite `.sqlite` exports, and CSV transaction exports.
- **Android & iOS Phone Notification Sync:** Automatically forward Google Wallet / bank notifications (via **MacroDroid** on Android) or Apple Pay transactions (via **Apple Shortcuts** on iOS) to a Todoist Sync Inbox, which Budget Tracker parses, matches to your accounts, and categorizes.
- **Keyword + Gemini AI Categorization:** Fast local keyword matching with optional Google AI Studio fallback and a real-time tester in Settings.
- **Forward-Looking Analytics:** Cashflow projections, recurring commitments heatmap, category insights, and project estimate budgets.

---

## Sharing with Friends (Zero Setup for Users)

Deploy the static build to **GitHub Pages**, **Cloudflare Pages**, **Vercel**, or **Netlify**. Friends simply open the URL—no Python, Node, or terminal scripts required.

### Option A: GitHub Pages (Included Workflow)
1. Push this repository to GitHub (`main` branch).
2. In **Settings → Pages**, set Source to **GitHub Actions**.
3. The workflow in [.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs unit tests, builds with the automatic GitHub Pages subpath, and publishes `dist/` over HTTPS.
4. **HTTPS features unlocked automatically on GitHub Pages:**
   - **Phone Quick Capture & WebRTC P2P Sync** (`capture.html#pair=...` QR pairing — pairing secrets live only in the URL `#hash` fragment and are never sent to any server).
   - **PWA installation & offline Service Worker** (`sw.js`) + **Android Web Share Target** (share receipt photos/screenshots directly into Quick Capture).
   - **Camera / Microphone capture** and **File System Access** auto-save folder sync on supported browsers.
5. **Zero bundled API keys:** API keys (Google AI Studio / Todoist) are **never** bundled into the static build; each user optionally enters their own key in **Settings**, stored strictly in their local browser (`localStorage`).

### Running Locally
```bash
npm install
npm run dev
```
The dev server is pinned to `http://localhost:5174` (and `127.0.0.1` automatically redirects to `localhost`) so your browser always reads the same IndexedDB database.

---

## Phone Sync Setup (Android & iOS)

1. Create a free Todoist account, create a dedicated project (e.g. `Budget Inbox`), and copy its **Project ID** and your **Todoist API Token** into **Settings → Sync & AI**.
2. **Android (MacroDroid):**
   - Open **Settings → Sync & AI → Android & iOS Setup Guide** and click **Download Template** (or check `public/integrations/android-todoist-sync.macro`).
   - Trigger: *Notification Received* from Google Wallet / your banking apps.
   - Action: `POST https://api.todoist.com/api/v1/tasks` forwarding `{ "source_os": "android", "app": "[not_app_name]", "title": "[not_title]", "notification": "[notification]" }`.
3. **iOS (Apple Shortcuts):**
   - Create an Automation triggered on Apple Pay Transaction that posts `{ "amount": ..., "merchant": ..., "card": ..., "date": ... }` to your Todoist Inbox project.

---

## Scripts
- `npm run dev` — Start local Vite server on `http://localhost:5174`
- `npm run build` — Typecheck and build production bundle into `dist/`
- `npm run lint` — Run ESLint
- `npm test` — Run unit tests (`tests/core.test.ts`)
