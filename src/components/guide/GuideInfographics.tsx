import type { CurrencyMode } from '@/lib/types';

/**
 * 1. Multi-Currency Convergence & Reconciliation Infographic
 */
export function CurrencyFlowGraphic({
  baseCurrency,
  currencyMode,
}: {
  baseCurrency: string;
  currencyMode: CurrencyMode;
}) {
  const modeLabel = currencyMode === 'live' ? 'LIVE FX RATES' : 'FIXED FX RATES';

  return (
    <figure className="my-2">
      <svg
        viewBox="0 0 820 210"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`Diagram showing 31+ currency accounts converting via ${modeLabel} into a unified ${baseCurrency} projection with bank reconciliation.`}
      >
        <defs>
          <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
          </marker>
          <marker id="arrow-emerald" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#10b981" />
          </marker>
        </defs>

        {/* Subtle canvas */}
        <rect x="0.5" y="0.5" width="819" height="209" rx="14" className="fill-muted/25 stroke-border/70" />

        {/* Left column: Multi-currency accounts */}
        <text x="28" y="34" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.6">
          31+ CURRENCIES
        </text>
        {[
          { y: 50, code: 'EUR', name: 'N26 · Revolut' },
          { y: 92, code: 'CHF', name: 'UBS · Cash' },
          { y: 134, code: 'USD', name: 'Wise · Cards' },
        ].map((item) => (
          <g key={item.code}>
            <rect x="28" y={item.y} width="168" height="32" rx="8" className="fill-background stroke-border" />
            <rect x="36" y={item.y + 6} width="38" height="20" rx="5" className="fill-muted" />
            <text x="55" y={item.y + 20} textAnchor="middle" className="fill-foreground font-mono text-[11px] font-medium">
              {item.code}
            </text>
            <text x="84" y={item.y + 20} className="fill-foreground/80 font-sans text-[12px]">
              {item.name}
            </text>
          </g>
        ))}
        <text x="28" y="187" className="fill-muted-foreground font-sans text-[11px]">
          + GBP, JPY, CAD &amp; 25 more
        </text>

        {/* Converging curves to FX Engine */}
        <path d="M 196 66 C 245 66, 250 105, 294 105" fill="none" className="stroke-muted-foreground/50" strokeWidth="1.5" markerEnd="url(#arrow-muted)" />
        <path d="M 196 108 L 294 108" fill="none" className="stroke-muted-foreground/50" strokeWidth="1.5" markerEnd="url(#arrow-muted)" />
        <path d="M 196 150 C 245 150, 250 111, 294 111" fill="none" className="stroke-muted-foreground/50" strokeWidth="1.5" markerEnd="url(#arrow-muted)" />

        {/* Center node: FX Engine */}
        <rect x="300" y="64" width="176" height="86" rx="12" className="fill-background stroke-foreground/25" strokeWidth="1.5" />
        <circle cx="320" cy="86" r="4" fill="#10b981" />
        <text x="331" y="90" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium" letterSpacing="1">
          {modeLabel}
        </text>
        <text x="316" y="114" className="fill-foreground font-sans text-[14px] font-semibold">
          FX Conversion
        </text>
        <text x="316" y="133" className="fill-muted-foreground font-sans text-[11.5px]">
          Auto-converts all totals
        </text>

        {/* Arrow to Base Currency Projection */}
        <path d="M 476 107 L 538 107" fill="none" stroke="#10b981" strokeWidth="1.8" markerEnd="url(#arrow-emerald)" />

        {/* Right node: Unified Base Currency Dashboard */}
        <rect x="546" y="42" width="246" height="126" rx="12" className="fill-background stroke-emerald-500/40" strokeWidth="1.5" />
        <text x="566" y="66" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.4">
          UNIFIED BASE VIEW
        </text>
        <text x="566" y="92" className="fill-foreground font-serif text-[22px] font-medium">
          {baseCurrency} Cashflow
        </text>
        <text x="566" y="112" className="fill-muted-foreground font-sans text-[12px]">
          Dashboards, charts &amp; projections
        </text>

        {/* Mini sparkline inside right node */}
        <path
          d="M 566 146 L 604 140 L 642 144 L 680 132 L 718 135 L 768 122"
          fill="none"
          stroke="#10b981"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="768" cy="122" r="3.5" fill="#10b981" />

        {/* Reconciliation return arc */}
        <path
          d="M 668 168 C 668 194, 388 194, 388 156"
          fill="none"
          className="stroke-muted-foreground/45"
          strokeWidth="1.25"
          strokeDasharray="4 4"
          markerEnd="url(#arrow-muted)"
        />
        <text x="528" y="196" textAnchor="middle" className="fill-muted-foreground font-mono text-[10px]">
          RECONCILE BALANCES ANYTIME · NO DOUBLE COUNTING
        </text>
      </svg>
    </figure>
  );
}

/**
 * 2. Zero-Server Phone-to-Desktop Capture Pipeline Infographic
 */
export function PhoneSyncPipelineGraphic() {
  const nodes = [
    {
      step: '01',
      title: 'Phone Capture',
      sub: 'Apple Pay · Google Wallet',
      sub2: 'Siri · Photos · Screenshots',
      accent: 'stroke-sky-500/50',
      dot: '#0ea5e9',
    },
    {
      step: '02',
      title: 'Zero-Server Bridge',
      sub: 'Synced Folder (inbox/)',
      sub2: 'or Todoist / WebRTC P2P',
      accent: 'stroke-indigo-500/50',
      dot: '#6366f1',
    },
    {
      step: '03',
      title: 'Unified Pipeline',
      sub: 'ID, hash & 15m dedupe',
      sub2: 'Regex · Vision · Local OCR',
      accent: 'stroke-amber-500/50',
      dot: '#f59e0b',
    },
    {
      step: '04',
      title: 'Local SQLite Vault',
      sub: 'vault/budget.sqlite + IDB',
      sub2: 'Match account & review',
      accent: 'stroke-emerald-500/50',
      dot: '#10b981',
    },
  ];

  return (
    <figure className="my-2">
      <svg
        viewBox="0 0 820 156"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Four-step zero-server pipeline: Phone captures from Apple Pay, Google Wallet, Siri, or receipts flow via Synced Vault Folder, Todoist, or WebRTC P2P into the unified deduplicating pipeline and save into your local SQLite Vault."
      >
        <defs>
          <marker id="pipe-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
          </marker>
        </defs>

        <rect x="0.5" y="0.5" width="819" height="155" rx="14" className="fill-muted/25 stroke-border/70" />

        {nodes.map((node, i) => {
          const x = 22 + i * 200;
          return (
            <g key={node.step}>
              <rect
                x={x}
                y="26"
                width="176"
                height="104"
                rx="11"
                className={`fill-background ${node.accent}`}
                strokeWidth="1.4"
              />
              <circle cx={x + 18} cy="46" r="4" fill={node.dot} />
              <text x={x + 29} y="50" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.2">
                STEP {node.step}
              </text>
              <text x={x + 14} y="76" className="fill-foreground font-sans text-[13.5px] font-semibold">
                {node.title}
              </text>
              <text x={x + 14} y="97" className="fill-muted-foreground font-sans text-[11.5px]">
                {node.sub}
              </text>
              <text x={x + 14} y="113" className="fill-muted-foreground font-sans text-[11.5px]">
                {node.sub2}
              </text>

              {i < nodes.length - 1 && (
                <line
                  x1={x + 178}
                  y1="78"
                  x2={x + 196}
                  y2="78"
                  className="stroke-muted-foreground/60"
                  strokeWidth="1.6"
                  markerEnd="url(#pipe-arrow)"
                />
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/**
 * 3. Receipt, Screenshot & Email Capture Paths Infographic
 */
export function EmailCapturePathsGraphic() {
  return (
    <figure className="my-2">
      <svg
        viewBox="0 0 820 206"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Comparison of two capture paths: Instant Share & Paste via Android POST Share Target, iOS Share Sheet Shortcut, Bookmarklet, or desktop paste, and Automatic Background Sync via Vault Inbox Folder or Todoist with cross-source deduplication."
      >
        <defs>
          <marker id="email-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
          </marker>
        </defs>

        <rect x="0.5" y="0.5" width="819" height="205" rx="14" className="fill-muted/25 stroke-border/70" />

        {/* Track A: Instant Capture */}
        <text x="26" y="31" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium" letterSpacing="1.5">
          PATH A · INSTANT CAPTURE (ZERO ACCOUNTS · PHOTOS, SCREENSHOTS &amp; EMAILS)
        </text>
        <rect x="26" y="42" width="212" height="46" rx="9" className="fill-background stroke-emerald-500/40" strokeWidth="1.3" />
        <text x="40" y="62" className="fill-foreground font-sans text-[12.5px] font-semibold">
          Share · Bookmarklet · ⌘V
        </text>
        <text x="40" y="78" className="fill-muted-foreground font-sans text-[11px]">
          Android POST · iOS Share · .eml
        </text>

        <line x1="238" y1="65" x2="294" y2="65" className="stroke-muted-foreground/60" strokeWidth="1.5" markerEnd="url(#email-arrow)" />

        <rect x="302" y="42" width="186" height="46" rx="9" className="fill-background stroke-border" />
        <text x="316" y="62" className="fill-foreground font-mono text-[11.5px] font-medium">
          P2P · inbox/ · #import
        </text>
        <text x="316" y="78" className="fill-muted-foreground font-sans text-[11px]">
          Direct local or synced drop
        </text>

        <path d="M 488 65 C 530 65, 530 106, 566 106" fill="none" className="stroke-muted-foreground/60" strokeWidth="1.5" markerEnd="url(#email-arrow)" />

        {/* Divider */}
        <line x1="26" y1="106" x2="516" y2="106" className="stroke-border/70" strokeDasharray="3 4" />

        {/* Track B: Automatic Background Sync */}
        <text x="26" y="130" className="fill-sky-600 dark:fill-sky-400 font-mono text-[10px] font-medium" letterSpacing="1.5">
          PATH B · AUTOMATIC BACKGROUND SYNC (IOS 17+ / ANDROID MACRODROID)
        </text>
        <rect x="26" y="141" width="212" height="46" rx="9" className="fill-background stroke-sky-500/40" strokeWidth="1.3" />
        <text x="40" y="161" className="fill-foreground font-sans text-[12.5px] font-semibold">
          Incoming Receipt Email
        </text>
        <text x="40" y="177" className="fill-muted-foreground font-sans text-[11px]">
          iOS Mail · Android Notif / IMAP
        </text>

        <line x1="238" y1="164" x2="294" y2="164" className="stroke-muted-foreground/60" strokeWidth="1.5" markerEnd="url(#email-arrow)" />

        <rect x="302" y="141" width="186" height="46" rx="9" className="fill-background stroke-border" />
        <text x="316" y="161" className="fill-foreground font-sans text-[12.5px] font-semibold">
          Vault inbox/ or Todoist
        </text>
        <text x="316" y="177" className="fill-muted-foreground font-sans text-[11px]">
          Polls on open, focus &amp; 60s
        </text>

        <path d="M 488 164 C 530 164, 530 122, 566 122" fill="none" className="stroke-muted-foreground/60" strokeWidth="1.5" markerEnd="url(#email-arrow)" />

        {/* Convergence: Unified Parser */}
        <rect x="574" y="42" width="220" height="145" rx="12" className="fill-background stroke-foreground/25" strokeWidth="1.5" />
        <text x="592" y="66" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.3">
          UNIFIED PIPELINE
        </text>
        <text x="592" y="90" className="fill-foreground font-sans text-[14px] font-semibold">
          Parse &amp; Dedupe
        </text>
        <text x="592" y="112" className="fill-muted-foreground font-sans text-[11.5px]">
          • Anchors on Total / Totale
        </text>
        <text x="592" y="130" className="fill-muted-foreground font-sans text-[11.5px]">
          • Cross-source 15m dedupe
        </text>
        <text x="592" y="148" className="fill-muted-foreground font-sans text-[11.5px]">
          • Vision + offline OCR fallback
        </text>
        <text x="592" y="166" className="fill-emerald-600 dark:fill-emerald-400 font-sans text-[11.5px] font-medium">
          • Archives to processed/
        </text>
      </svg>
    </figure>
  );
}

/**
 * 4. Smart Categorization & Receipt OCR Waterfall Infographic
 */
export function CategorizationCascadeGraphic({ aiModel }: { aiModel: string }) {
  return (
    <figure className="w-full">
      <svg
        viewBox="0 0 380 310"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`Categorization waterfall: Incoming transaction checks offline keyword rules and local OCR first (100% private, no key needed), then optionally uses your own free Google AI Studio key (${aiModel}) for unknown merchants and complex receipts.`}
      >
        <defs>
          <marker id="cat-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
          </marker>
        </defs>

        <rect x="0.5" y="0.5" width="379" height="309" rx="14" className="fill-muted/25 stroke-border/70" />

        {/* Input */}
        <rect x="24" y="20" width="332" height="46" rx="10" className="fill-background stroke-border" />
        <text x="40" y="39" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.2">
          INCOMING TRANSACTION OR RECEIPT
        </text>
        <text x="40" y="56" className="fill-foreground font-mono text-[12px]">
          &quot;Esselunga Milano · 42.80 EUR&quot;
        </text>

        <line x1="190" y1="66" x2="190" y2="88" className="stroke-muted-foreground/60" strokeWidth="1.5" markerEnd="url(#cat-arrow)" />

        {/* Tier 1: Local-first */}
        <rect x="24" y="94" width="332" height="68" rx="10" className="fill-background stroke-emerald-500/50" strokeWidth="1.4" />
        <circle cx="42" cy="114" r="4" fill="#10b981" />
        <text x="53" y="118" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium" letterSpacing="1.1">
          DEFAULT · 100% LOCAL &amp; OFFLINE
        </text>
        <text x="40" y="138" className="fill-foreground font-sans text-[13px] font-semibold">
          Keywords + Local Tesseract OCR
        </text>
        <text x="40" y="153" className="fill-muted-foreground font-sans text-[11.5px]">
          Works out of the box with zero API keys.
        </text>

        {/* Fallback arrow */}
        <line x1="190" y1="162" x2="190" y2="190" className="stroke-muted-foreground/60" strokeWidth="1.5" strokeDasharray="3 3" markerEnd="url(#cat-arrow)" />
        <rect x="116" y="167" width="148" height="16" rx="4" className="fill-muted" />
        <text x="190" y="178" textAnchor="middle" className="fill-muted-foreground font-mono text-[9.5px]">
          OPTIONAL BYO KEY SET
        </text>

        {/* Tier 2: Optional BYO Gemini AI */}
        <rect x="24" y="196" width="332" height="72" rx="10" className="fill-background stroke-indigo-500/50" strokeWidth="1.4" />
        <circle cx="42" cy="216" r="4" fill="#6366f1" />
        <text x="53" y="220" className="fill-indigo-600 dark:fill-indigo-400 font-mono text-[10px] font-medium" letterSpacing="1.1">
          OPTIONAL · YOUR OWN FREE GEMINI KEY
        </text>
        <text x="40" y="240" className="fill-foreground font-sans text-[13px] font-semibold">
          {aiModel} (Vision &amp; Text)
        </text>
        <text x="40" y="257" className="fill-muted-foreground font-sans text-[11.5px]">
          Stored only in your browser · Never bundled publicly
        </text>

        {/* Footer note */}
        <text x="190" y="292" textAnchor="middle" className="fill-muted-foreground font-mono text-[10px]">
          TEST ANY NOTIFICATION LIVE IN SETTINGS → SYNC &amp; AI
        </text>
      </svg>
    </figure>
  );
}

/**
 * 5. Local-First SQLite Vault (IndexedDB + Disk Folder) Infographic
 */
export function LocalStorageVaultGraphic({ origin }: { origin: string }) {
  const displayOrigin = origin.length > 34 ? `${origin.slice(0, 31)}…` : origin || 'your-browser-origin';

  return (
    <figure className="w-full">
      <svg
        viewBox="0 0 380 310"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Diagram showing Budget Tracker's local-first architecture: data stays inside your browser's IndexedDB SQLite database, optionally mirrors live to vault/budget.sqlite in your synced cloud folder, syncs safely across multiple tabs, and exports to JSON, SQLite, or CSV."
      >
        <defs>
          <marker id="vault-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#10b981" />
          </marker>
        </defs>

        <rect x="0.5" y="0.5" width="379" height="309" rx="14" className="fill-muted/25 stroke-border/70" />

        {/* Browser Origin Boundary */}
        <rect x="20" y="16" width="340" height="198" rx="12" className="fill-background stroke-emerald-500/45" strokeWidth="1.5" />
        <rect x="34" y="28" width="312" height="24" rx="6" className="fill-muted/60" />
        <circle cx="47" cy="40" r="3.5" fill="#10b981" />
        <text x="58" y="44" className="fill-foreground font-mono text-[10.5px]">
          {displayOrigin}
        </text>

        {/* Two tabs */}
        <rect x="34" y="62" width="136" height="40" rx="8" className="fill-muted/35 stroke-border" />
        <text x="102" y="80" textAnchor="middle" className="fill-foreground font-sans text-[12px] font-semibold">
          Tab A
        </text>
        <text x="102" y="94" textAnchor="middle" className="fill-muted-foreground font-sans text-[10.5px]">
          Dashboard
        </text>

        <rect x="210" y="62" width="136" height="40" rx="8" className="fill-muted/35 stroke-border" />
        <text x="278" y="80" textAnchor="middle" className="fill-foreground font-sans text-[12px] font-semibold">
          Tab B
        </text>
        <text x="278" y="94" textAnchor="middle" className="fill-muted-foreground font-sans text-[10.5px]">
          Transactions
        </text>

        {/* Multi-tab sync bidirectional arrow */}
        <line x1="173" y1="82" x2="207" y2="82" stroke="#10b981" strokeWidth="1.5" markerStart="url(#vault-arrow)" markerEnd="url(#vault-arrow)" />

        {/* SQLite Vault */}
        <rect x="34" y="114" width="312" height="88" rx="10" className="fill-emerald-500/8 stroke-emerald-500/40" strokeWidth="1.3" />
        <text x="50" y="135" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium" letterSpacing="1.2">
          LOCAL SQLITE · INDEXEDDB + DISK VAULT
        </text>
        <text x="50" y="155" className="fill-foreground font-sans text-[13px] font-semibold">
          vault/budget.sqlite (Auto-Saved)
        </text>
        <text x="50" y="173" className="fill-muted-foreground font-sans text-[11px]">
          Mirrors to iCloud / OneDrive / Google Drive / Syncthing
        </text>
        <text x="50" y="190" className="fill-muted-foreground font-sans text-[10.5px]">
          Survives browser clears · Zero developer server
        </text>

        {/* Export arrows */}
        <line x1="190" y1="214" x2="190" y2="238" stroke="#10b981" strokeWidth="1.5" markerEnd="url(#vault-arrow)" />

        {/* Export pills */}
        <text x="24" y="257" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.2">
          PORTABLE EXPORTS
        </text>
        {[
          { x: 24, ext: '.json', desc: 'Full backup' },
          { x: 138, ext: '.sqlite', desc: 'Raw DB' },
          { x: 252, ext: '.csv', desc: 'Spreadsheets' },
        ].map((b) => (
          <g key={b.ext}>
            <rect x={b.x} y="266" width="104" height="30" rx="7" className="fill-background stroke-border" />
            <text x={b.x + 12} y="285" className="fill-foreground font-mono text-[11.5px] font-medium">
              {b.ext}
            </text>
            <text x={b.x + 56} y="285" className="fill-muted-foreground font-sans text-[10px]">
              {b.desc}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/**
 * 6. Friend Sharing Handoff Infographic
 */
export function FriendShareFlowGraphic() {
  return (
    <figure className="my-2">
      <svg
        viewBox="0 0 820 128"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Handoff diagram: You publish the static HTTPS PWA once on GitHub Pages or Cloudflare Pages at zero cost, send only the URL, and your friend opens a fresh private local database on Mac or Windows with zero install warnings."
      >
        <defs>
          <marker id="share-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
          </marker>
        </defs>

        <rect x="0.5" y="0.5" width="819" height="127" rx="14" className="fill-muted/25 stroke-border/70" />

        {/* Left: You */}
        <rect x="24" y="22" width="232" height="84" rx="11" className="fill-background stroke-border" strokeWidth="1.3" />
        <text x="40" y="44" className="fill-muted-foreground font-mono text-[10px]" letterSpacing="1.3">
          YOU · ONCE · $0
        </text>
        <text x="40" y="67" className="fill-foreground font-sans text-[14px] font-semibold">
          Publish HTTPS PWA
        </text>
        <text x="40" y="87" className="fill-muted-foreground font-sans text-[11.5px]">
          GitHub Pages · Zero backend
        </text>

        <line x1="256" y1="64" x2="312" y2="64" className="stroke-muted-foreground/60" strokeWidth="1.6" markerEnd="url(#share-arrow)" />

        {/* Center: Single URL */}
        <rect x="318" y="30" width="184" height="68" rx="34" className="fill-background stroke-foreground/25" strokeWidth="1.4" />
        <text x="410" y="59" textAnchor="middle" className="fill-foreground font-mono text-[12px] font-medium">
          1 HTTPS Link
        </text>
        <text x="410" y="78" textAnchor="middle" className="fill-muted-foreground font-sans text-[11px]">
          Zero secrets · Zero tracking
        </text>

        <line x1="502" y1="64" x2="558" y2="64" className="stroke-muted-foreground/60" strokeWidth="1.6" markerEnd="url(#share-arrow)" />

        {/* Right: Friend */}
        <rect x="564" y="22" width="232" height="84" rx="11" className="fill-background stroke-emerald-500/45" strokeWidth="1.4" />
        <text x="580" y="44" className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium" letterSpacing="1.3">
          FRIEND · MAC / WIN · 2 MINS
        </text>
        <text x="580" y="67" className="fill-foreground font-sans text-[14px] font-semibold">
          Private Local Vault
        </text>
        <text x="580" y="87" className="fill-muted-foreground font-sans text-[11.5px]">
          Install PWA · Pick OS pair
        </text>
      </svg>
    </figure>
  );
}
