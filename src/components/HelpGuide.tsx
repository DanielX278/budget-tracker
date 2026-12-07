import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Copy,
  Check,
  Download,
  Settings,
  ArrowLeft,
  PlayCircle,
  Database,
  RefreshCw,
  Sparkles,
  Bookmark,
  ArrowRight,
  Receipt,
  Info,
  CheckCircle2,
  Circle,
  Rocket,
  FolderOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import {
  TODOIST_TASKS_ENDPOINT,
  buildAndroidMacroPayloadTemplate,
  buildIosShortcutPayloadTemplate,
  buildMacroDroidTemplateJson,
  buildAndroidEmailNotificationPayloadTemplate,
  buildAndroidEmailImapPayloadTemplate,
  buildAndroidEmailMacroDroidTemplateJson,
  buildIosEmailShortcutPayloadTemplate,
  buildIosShareSheetUrlTemplate,
} from '@/lib/mobileSyncSetup';
import { buildReceiptBookmarklet } from '@/lib/receiptImport';
import { DEFAULT_AI_MODEL } from '@/lib/categorizer';
import { isStoragePersisted } from '@/lib/database';
import { triggerFileDownload } from '@/lib/backup';
import { Button } from '@/components/ui/button';
import { PhonePairingCard } from '@/components/PhonePairingCard';
import { VaultFolderCard } from '@/components/VaultFolderCard';
import { OsPairSetupWizard } from '@/components/OsPairSetupWizard';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { cn } from '@/lib/utils';
import {
  ChapterHeader,
  EditorialSteps,
  CalloutRail,
  CodeBlock,
  InlineCode,
  StatusPill,
  UnderlineTabs,
} from '@/components/guide/GuidePrimitives';
import {
  CurrencyFlowGraphic,
  PhoneSyncPipelineGraphic,
  EmailCapturePathsGraphic,
  CategorizationCascadeGraphic,
  LocalStorageVaultGraphic,
  FriendShareFlowGraphic,
} from '@/components/guide/GuideInfographics';

interface HelpGuideProps {
  onOpenSettings: (tab: 'general' | 'integrations' | 'categorization' | 'data') => void;
  onLaunchOnboarding: () => void;
  onResumeOnboarding?: () => void;
  onBack: () => void;
  onSwitchToSimplified?: () => void;
  phoneSyncState?: SyncConnectionState;
  connectedPhones?: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
}

const CHAPTERS = [
  { id: 'getting-started', num: '01', label: 'Getting Started' },
  { id: 'phone-sync', num: '02', label: 'Phone Sync' },
  { id: 'email-sync', num: '03', label: 'Receipts & Email' },
  { id: 'ai-categorization', num: '04', label: 'AI & Receipt Vision' },
  { id: 'data-backups', num: '05', label: 'Privacy & Backups' },
  { id: 'share-with-friend', num: '06', label: 'Share with a Friend' },
  { id: 'next-steps', num: '07', label: 'Next Steps' },
] as const;

type PhoneTab = 'android' | 'ios' | 'manual';
type EmailTab = 'local' | 'ios-email' | 'android-email';

export function HelpGuide({
  onOpenSettings,
  onLaunchOnboarding,
  onResumeOnboarding,
  onBack,
  onSwitchToSimplified,
  phoneSyncState = 'idle',
  connectedPhones = 0,
  onPairingRegenerated,
  sync,
}: HelpGuideProps) {
  const { baseCurrency, currencyMode, accounts } = useData();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [activeChapter, setActiveChapter] = useState<string>(CHAPTERS[0].id);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('android');
  const [emailTab, setEmailTab] = useState<EmailTab>('local');

  const todoistToken = typeof localStorage !== 'undefined' ? (localStorage.getItem('budgetTracker_todoistToken') || '') : '';
  const todoistInboxId = typeof localStorage !== 'undefined' ? (localStorage.getItem('budgetTracker_todoistInboxId') || '') : '';
  const aiToken = typeof localStorage !== 'undefined' ? (localStorage.getItem('budgetTracker_aiToken') || '') : '';
  const todoistConnected = Boolean(todoistToken && todoistInboxId);
  const byoAiActive = Boolean(aiToken.trim());

  useEffect(() => {
    void isStoragePersisted().then(setPersisted);
  }, []);

  // Scroll-spy for the sticky chapter rail
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const elements = CHAPTERS.map(c => document.getElementById(c.id)).filter(Boolean) as HTMLElement[];
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveChapter(visible[0].target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 },
    );

    elements.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const copyText = useCallback((key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 1800);
    });
  }, []);

  const handleDownloadMacroDroid = () => {
    const content = buildMacroDroidTemplateJson(todoistToken, todoistInboxId);
    triggerFileDownload('android-todoist-sync.macro', content, 'application/json');
    toast.success('MacroDroid payment template downloaded');
  };

  const handleDownloadEmailMacroDroid = () => {
    const content = buildAndroidEmailMacroDroidTemplateJson(todoistToken, todoistInboxId);
    triggerFileDownload('android-email-sync.macro', content, 'application/json');
    toast.success('MacroDroid email receipt template downloaded');
  };

  const androidPayload = buildAndroidMacroPayloadTemplate(todoistInboxId);
  const iosPayload = buildIosShortcutPayloadTemplate(todoistInboxId);
  const androidEmailNotifPayload = buildAndroidEmailNotificationPayloadTemplate(todoistInboxId);
  const androidEmailImapPayload = buildAndroidEmailImapPayloadTemplate(todoistInboxId);
  const iosEmailPayload = buildIosEmailShortcutPayloadTemplate(todoistInboxId);
  const authHeader = `Authorization: Bearer ${todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN'}`;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost ? 'https://<your-username>.github.io/budget-tracker/' : currentAppUrl;
  const bookmarkletCode = buildReceiptBookmarklet(currentAppUrl || shareUrl);
  const iosShareSheetUrl = buildIosShareSheetUrlTemplate(currentAppUrl || shareUrl);

  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode, emailTab]);

  const friendInviteMessage = [
    `Hey! Try out my Budget Tracker app here: ${shareUrl}`,
    ``,
    `• $0 forever, zero signup, zero server — install it directly from Chrome/Edge on Mac or Windows (no unsigned-app warnings) and all your data stays locally on your device.`,
    `• On first open, a 3-step setup wizard lets you pick your currency and add accounts (or load sample data).`,
    `• Connect a Synced Vault Folder (iCloud Drive, OneDrive, Google Drive, or Syncthing) in ℹ️ Info to auto-save vault/budget.sqlite on disk and auto-import phone captures even while your laptop is closed.`,
    `• Pick your device pair (Mac+iPhone, Windows+iPhone, Windows+Android, or Mac+Android) in ℹ️ Info for Apple Pay, Google Wallet, Siri voice logging, screenshots, and 1-scan QR Quick Capture.`,
    `• Everything works locally with keywords + offline OCR out of the box (optional: add your own free Google AI Studio key in Settings for Gemini Vision).`,
  ].join('\n');

  const scrollToChapter = (id: string) => {
    setActiveChapter(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-6xl mx-auto pb-20">
      {/* Legacy Single-Page Reference Banner */}
      {onSwitchToSimplified && (
        <div className="mb-8 rounded-xl border border-border/80 bg-muted/40 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-foreground">
              Viewing legacy single-page reference
            </p>
            <p className="text-xs text-muted-foreground">
              Switch back anytime to the simplified multi-page Info Hub.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onSwitchToSimplified}
            className="shrink-0 gap-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Simplified Info
          </Button>
        </div>
      )}

      {/* Resume Onboarding Banner (when opened before finishing onboarding) */}
      {onResumeOnboarding && (
        <div className="mb-10 border-l-4 border-primary bg-primary/5 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-r-lg">
          <div className="flex items-start gap-3.5">
            <PlayCircle className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-[15px] font-semibold text-foreground">First-time setup is paused</p>
              <p className="text-sm text-foreground/75">
                Read through the guide at your own pace, then resume the setup wizard whenever you’re ready.
              </p>
            </div>
          </div>
          <Button onClick={onResumeOnboarding} size="sm" className="shrink-0">
            Resume Setup Wizard
          </Button>
        </div>
      )}

      {/* Editorial Hero */}
      <header className="pb-12 border-b border-border/80">
        <div className="flex items-center justify-between gap-4 mb-8">
          <span className="font-mono text-xs uppercase tracking-[0.22em] text-muted-foreground">
            Handbook &amp; Setup Reference
          </span>
          <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5 text-foreground/80 hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back to App
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-10 lg:gap-14 items-end">
          <div className="space-y-5">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium leading-[1.08] tracking-[-0.02em] text-foreground">
              Guide &amp; Setup Info
            </h1>
            <p className="text-lg sm:text-[19px] leading-[1.65] text-foreground/75 max-w-2xl">
              Everything you need to run locally on Mac or Windows as an HTTPS PWA, bind a zero-account Synced Vault &amp; Inbox Folder (iCloud Drive, OneDrive, Google Drive, or Syncthing), automate Apple Pay, Google Wallet, Siri, screenshots, and email receipts, and share safely with friends.
            </p>
          </div>

          {/* Live System Readiness Telemetry (borderless hairline rows) */}
          <dl className="divide-y divide-border/70 border-y border-border/70 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Base Currency</dt>
              <dd className="font-mono text-xs font-medium text-foreground">
                {baseCurrency} · {currencyMode === 'live' ? 'Live Rates' : 'Fixed Rates'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Accounts</dt>
              <dd className="font-mono text-xs font-medium text-foreground">
                {accounts.length} configured
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Phone Sync</dt>
              <dd>
                <StatusPill tone={sync?.vaultStatus === 'connected' || connectedPhones > 0 || todoistConnected ? 'emerald' : 'neutral'}>
                  {sync?.vaultStatus === 'connected'
                    ? `Vault (${sync.vaultFolderName ?? 'Connected'})`
                    : connectedPhones > 0
                      ? `${connectedPhones} Phone Live (P2P)`
                      : todoistConnected
                        ? 'Todoist Connected'
                        : phoneSyncState === 'listening'
                          ? 'QR Pairing Ready'
                          : 'Not Configured'}
                </StatusPill>
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Vault Folder</dt>
              <dd>
                <StatusPill
                  tone={
                    sync?.vaultStatus === 'connected'
                      ? 'emerald'
                      : sync?.vaultStatus === 'needs_permission'
                        ? 'amber'
                        : 'neutral'
                  }
                >
                  {sync?.vaultStatus === 'connected'
                    ? sync.vaultFolderName || 'Connected'
                    : sync?.vaultStatus === 'needs_permission'
                      ? 'Needs Reconnect'
                      : sync?.vaultSupported === false
                        ? 'IndexedDB Only'
                        : 'Not Connected'}
                </StatusPill>
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Local Storage</dt>
              <dd>
                <StatusPill tone={persisted ? 'emerald' : 'amber'}>
                  {persisted === null ? 'Checking…' : persisted ? 'Persistent' : 'Standard'}
                </StatusPill>
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Parsing &amp; AI</dt>
              <dd>
                <StatusPill tone={byoAiActive ? 'indigo' : 'emerald'}>
                  {byoAiActive ? 'BYO Gemini Key Active' : '100% Local (Keywords + OCR)'}
                </StatusPill>
              </dd>
            </div>
          </dl>
        </div>
      </header>

      {/* Mobile / Tablet Chapter Navigation */}
      <nav
        aria-label="Guide chapters"
        className="lg:hidden sticky top-14 z-30 -mx-4 px-4 py-3 bg-background/95 backdrop-blur border-b border-border/70 overflow-x-auto"
      >
        <div className="flex items-center gap-2 min-w-max">
          {CHAPTERS.map((ch) => {
            const active = activeChapter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => scrollToChapter(ch.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer',
                  active
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/70',
                )}
              >
                <span className="font-mono opacity-70">{ch.num}</span>
                <span>{ch.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Two-Column Editorial Layout: Sticky Left Rail + Open Chapters */}
      <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-12 xl:gap-16 pt-10 lg:pt-14">
        {/* Sticky Desktop Chapter Rail */}
        <aside className="hidden lg:block">
          <nav aria-label="Guide chapters" className="sticky top-24 space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Contents
            </p>
            <ul className="space-y-1 border-l border-border/70">
              {CHAPTERS.map((ch) => {
                const active = activeChapter === ch.id;
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      onClick={() => scrollToChapter(ch.id)}
                      className={cn(
                        'w-full text-left pl-4 py-2 -ml-px border-l-2 text-sm transition-colors flex items-baseline gap-2.5 cursor-pointer',
                        active
                          ? 'border-foreground text-foreground font-medium'
                          : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
                      )}
                    >
                      <span className="font-mono text-[11px] opacity-60">{ch.num}</span>
                      <span>{ch.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="pt-4 border-t border-border/60 space-y-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onResumeOnboarding ?? onLaunchOnboarding}
                className="w-full justify-start gap-2 text-xs"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                {onResumeOnboarding ? 'Resume Wizard' : 'Setup Wizard'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenSettings('general')}
                className="w-full justify-start gap-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <Settings className="h-3.5 w-3.5" />
                Open Settings
              </Button>
            </div>
          </nav>
        </aside>

        {/* Editorial Chapters */}
        <div className="min-w-0 divide-y divide-border/80">
          {/* ── CHAPTER 01: GETTING STARTED & CURRENCIES ─────────────────── */}
          <section id="getting-started" className="scroll-mt-24 pb-16 space-y-8">
            <ChapterHeader
              number="01"
              title="Getting Started, Currencies & Accounts"
              lead="Track accounts and transactions in 31+ currencies while viewing unified cashflow projections in your chosen base currency."
              status={
                <StatusPill tone="emerald">
                  Base: {baseCurrency} · {currencyMode === 'live' ? 'Live Rates' : 'Fixed Rates'}
                </StatusPill>
              }
            />

            <CurrencyFlowGraphic baseCurrency={baseCurrency} currencyMode={currencyMode} />

            {/* Open 3-Column Typographic Step Strip (no cards) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-2">
              <div className="border-t border-border/80 pt-5 space-y-2.5">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Step 01 · Base Currency
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Pick your main currency
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Choose your base currency in <strong className="font-semibold text-foreground">Settings → General</strong>. Dashboards, charts, and projections convert all foreign accounts and expenses automatically.
                </p>
              </div>

              <div className="border-t border-border/80 pt-5 space-y-2.5">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Step 02 · Add Accounts
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Mirror your real wallets
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Add each bank, card, or wallet (e.g. <InlineCode>Revolut</InlineCode>, <InlineCode>N26</InlineCode>, <InlineCode>UBS</InlineCode>, <InlineCode>Cash</InlineCode>) in <strong className="font-semibold text-foreground">Accounts</strong>. You currently have <strong className="font-semibold text-foreground">{accounts.length}</strong> account{accounts.length !== 1 ? 's' : ''}.
                </p>
              </div>

              <div className="border-t border-border/80 pt-5 space-y-2.5">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Step 03 · Reconcile Anytime
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Snap to real bank totals
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Use <strong className="font-semibold text-foreground">Accounts → Reconcile Balances</strong> whenever you want to snap balances to your real bank totals—discrepancies are logged automatically without double-counting past items.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="outline" size="sm" onClick={() => onOpenSettings('general')} className="gap-2">
                <Settings className="h-4 w-4" /> Open General Settings
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={onResumeOnboarding ?? onLaunchOnboarding}
                className="gap-2"
              >
                <PlayCircle className="h-4 w-4" /> {onResumeOnboarding ? 'Resume Setup Wizard' : 'Launch Setup Wizard'}
              </Button>
            </div>
          </section>

          {/* ── CHAPTER 02: PHONE CAPTURE & SYNC ─────────────────────────── */}
          <section id="phone-sync" className="scroll-mt-24 py-16 space-y-8">
            <ChapterHeader
              number="02"
              title="Phone Capture & Sync (Android & iOS)"
              lead={
                <>
                  Connect a <strong className="font-semibold text-foreground">Synced Vault &amp; Inbox Folder</strong> (iCloud Drive, OneDrive, Google Drive, or Syncthing) for zero-account disk persistence and background Apple Pay, Google Wallet, receipt, and Siri captures—or pair live over <strong className="font-semibold text-foreground">WebRTC P2P</strong> or the <strong className="font-semibold text-foreground">Todoist HTTP Bridge</strong>.
                </>
              }
              status={
                <StatusPill tone={sync?.vaultStatus === 'connected' || connectedPhones > 0 || todoistConnected ? 'emerald' : 'neutral'}>
                  {sync?.vaultStatus === 'connected'
                    ? `Vault (${sync.vaultFolderName ?? 'Connected'})`
                    : connectedPhones > 0
                      ? `${connectedPhones} Phone Live (P2P)`
                      : todoistConnected
                        ? 'Todoist Auto-Sync Active'
                        : 'Ready to Pair'}
                </StatusPill>
              }
            />

            {sync && <VaultFolderCard sync={sync} />}

            <OsPairSetupWizard
              todoistToken={todoistToken}
              todoistInboxId={todoistInboxId}
            />

            {/* Tier 1: Zero-Account QR Phone Pairing */}
            <PhonePairingCard
              connectionState={phoneSyncState}
              connectedPhones={connectedPhones}
              onPairingRegenerated={onPairingRegenerated}
            />

            {/* How Paired Quick Capture Works (3-column editorial strip) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-2">
              <div className="border-t border-border/80 pt-5 space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Cash &amp; Quick Notes
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Type or dictate in 2 seconds
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Enter natural text like <InlineCode>12.50 coffee</InlineCode> or <InlineCode>45€ coop</InlineCode> (or use your phone keyboard’s microphone) and optionally tap an account chip (<InlineCode>Cash</InlineCode>, <InlineCode>Revolut</InlineCode>) synced from desktop.
                </p>
              </div>

              <div className="border-t border-border/80 pt-5 space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Paper Receipts &amp; Screenshots
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Snap a photo, AI reads the total
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Tap <strong className="font-semibold text-foreground">Snap Receipt</strong>, <strong className="font-semibold text-foreground">Gallery</strong>, or <strong className="font-semibold text-foreground">Paste</strong>—or on Android, share any screenshot/photo straight from Gallery via <strong className="font-semibold text-foreground">Share → Budget Tracker</strong>. Images compress on-device, stream to desktop, and parse locally with offline OCR (or Gemini Vision if you added your own free key).
                </p>
              </div>

              <div className="border-t border-border/80 pt-5 space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Offline Queue &amp; Folder Fallback
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Works even when laptop is asleep
                </h3>
                <p className="text-[15px] leading-[1.7] text-foreground/80">
                  Captures save safely in your phone’s local outbox when offline and flush automatically over hardened WebRTC (STUN + backoff) when both devices meet—or tap the <strong className="font-semibold text-foreground">Share</strong> icon on any pending item to drop it straight into your synced <InlineCode>BudgetTracker/inbox/</InlineCode> folder.
                </p>
              </div>
            </div>

            {/* Why QR Pairing Works & Pairing Persistence (Plain-English Explainer) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 rounded-xl border border-border/80 bg-muted/20 p-6">
              <div className="space-y-3">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-primary">
                  How It Works
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  How does this work with no account—and even on a local laptop?
                </h3>
                <ul className="space-y-2.5 text-sm leading-[1.65] text-foreground/80">
                  <li>
                    <strong className="font-semibold text-foreground">Think of it like a private walkie-talkie:</strong> When you scan the QR code, your laptop hands your phone a secret random channel &amp; passcode directly through your camera. Neither device needs a login, email, or cloud account.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Why it works even when your laptop is private (<InlineCode>localhost</InlineCode>):</strong> Your phone never has to “break into” your home Wi-Fi or connect to a server on your laptop. Instead, both browsers meet through a quick digital switchboard (just like a video call) and open a direct private line—even if your phone is on 5G miles away.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Nothing is stored in the cloud:</strong> Your phone only ever sees your account names (like <em>Cash</em> or <em>Revolut</em>)—never your balances or spending history.
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                  Pair Once · Stays Paired
                </p>
                <h3 className="text-base font-semibold text-foreground">
                  Will you ever need to scan the QR code again?
                </h3>
                <p className="text-sm leading-[1.65] text-foreground/80">
                  <strong className="font-semibold text-foreground">No—scan once and you’re set.</strong> Both your laptop and your phone save that private channel locally, so they remember each other after restarts, reboots, and switching between Wi-Fi and 5G. Whenever both are open, anything you logged offline flows straight over automatically.
                </p>
                <p className="text-xs font-medium text-foreground pt-1">
                  You only need to rescan if you intentionally:
                </p>
                <ul className="list-disc list-inside space-y-1 text-xs leading-[1.6] text-muted-foreground">
                  <li>Click <strong className="text-foreground">Reset QR</strong> on desktop (instantly cuts off old phones—handy if a phone is lost).</li>
                  <li>Tap <strong className="text-foreground">Unpair Phone</strong> on the mobile Quick Capture screen.</li>
                  <li>Clear browser data, switch browsers, or move to a new phone/laptop.</li>
                </ul>
              </div>
            </div>

            <div className="pt-4 space-y-6 border-t">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  Architecture Overview · Dual-Track Zero-Server Pipeline
                </p>
                <h3 className="text-xl font-semibold text-foreground mt-1">
                  How Captures Flow From Phone to Local SQLite Vault
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Every channel—Synced Vault Folder (<InlineCode>inbox/</InlineCode>), WebRTC P2P Quick Capture, and the optional Todoist HTTP Bridge—runs through one unified pipeline with SQLite ID, content-hash, and 15-minute cross-source deduplication. Desktop polls automatically on open, window focus, and every 60 seconds.
                </p>
              </div>

              <PhoneSyncPipelineGraphic />
            </div>

            {/* Universal HTTP Fallback (Todoist Bridge for Safari / Firefox / 1-app Android) */}
            <div className="border-l-2 border-emerald-500/70 pl-6 py-1 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                    Optional Universal Fallback · Safari, Firefox &amp; 5G HTTP
                  </p>
                  <h3 className="text-lg font-semibold text-foreground mt-0.5">
                    Todoist HTTP Bridge (No Folder Sync Required)
                  </h3>
                </div>
                <Button variant="outline" size="sm" onClick={() => onOpenSettings('integrations')} className="gap-2">
                  <Settings className="h-4 w-4" /> Configure Todoist in Settings
                </Button>
              </div>

              <p className="text-sm text-muted-foreground">
                Prefer not to bind a local folder (e.g., you use Safari or Firefox on desktop, or want a 1-app Android MacroDroid setup over 5G)? You can route Apple Shortcuts and MacroDroid through your own free Todoist project instead:
              </p>

              <EditorialSteps
                steps={[
                  <>Create a free <strong className="font-semibold text-foreground">Todoist</strong> account and add a dedicated project (e.g. <InlineCode>Budget Inbox</InlineCode>).</>,
                  <>Find your <strong className="font-semibold text-foreground">API Token</strong> in Todoist under <em>Settings → Integrations → Developer</em>.</>,
                  <>Copy the <strong className="font-semibold text-foreground">Project ID</strong> from the Todoist web URL when viewing that project (the numeric ID at the end of the URL).</>,
                  <>Paste both into <strong className="font-semibold text-foreground">Settings → Sync &amp; AI</strong> and click <strong className="font-semibold text-foreground">Save Settings</strong>.</>,
                ]}
              />
            </div>

            {/* Platform Switcher */}
            <div className="space-y-6 pt-2">
              <UnderlineTabs<PhoneTab>
                ariaLabel="Phone sync platform"
                value={phoneTab}
                onChange={setPhoneTab}
                options={[
                  { id: 'android', label: 'Android', meta: 'MacroDroid' },
                  { id: 'ios', label: 'iOS', meta: 'Apple Shortcuts' },
                  { id: 'manual', label: 'Quick Text Format', meta: 'Any Device' },
                ]}
              />

              {phoneTab === 'android' && (
                <div role="tabpanel" className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-[15px] leading-[1.7] text-foreground/80 max-w-xl">
                      Reads Google Wallet and banking app notifications automatically using <strong className="font-semibold text-foreground">MacroDroid</strong> (free on Google Play). Download the real <InlineCode>.macro</InlineCode> file (pre-filled with your Todoist token &amp; Project ID) and import it directly, or follow the 4 manual steps below.
                    </p>
                    <Button size="sm" variant="secondary" onClick={handleDownloadMacroDroid} className="gap-2 shrink-0">
                      <Download className="h-4 w-4" /> Download .macro File
                    </Button>
                  </div>

                  <EditorialSteps
                    steps={[
                      <>Install <strong className="font-semibold text-foreground">MacroDroid</strong> on your Android phone and grant it <em>Notification Access</em> when prompted.</>,
                      <><strong>Fastest way:</strong> Click <strong className="font-semibold text-foreground">Download .macro File</strong> above, transfer/open it on your phone via MacroDroid’s <em>Export/Import → Import Macro</em>, then open the <em>Notification Received</em> trigger to add your own banking apps (Revolut, N26, Wise, UBS, etc.).</>,
                      <><strong>Manual fallback:</strong> Tap <strong className="font-semibold text-foreground">Add Macro</strong> → Trigger <em>Device Events → Notification → Notification Received</em> → Action <em>Web Interactions → HTTP Request</em> (<InlineCode>POST</InlineCode>, <InlineCode>application/json</InlineCode>).</>,
                      <>Paste the <strong className="font-semibold text-foreground">URL</strong>, <strong className="font-semibold text-foreground">Authorization Header</strong>, and <strong className="font-semibold text-foreground">JSON Body</strong> below:</>,
                    ]}
                  />

                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CodeBlock
                        label="Request URL (POST)"
                        value={TODOIST_TASKS_ENDPOINT}
                        copied={copiedKey === 'android-url'}
                        onCopy={() => copyText('android-url', TODOIST_TASKS_ENDPOINT)}
                      />
                      <CodeBlock
                        label="HTTP Header"
                        value={authHeader}
                        copied={copiedKey === 'android-header'}
                        onCopy={() => copyText('android-header', authHeader)}
                      />
                    </div>
                    <CodeBlock
                      label="JSON Body (uses MacroDroid magic text)"
                      value={androidPayload}
                      copied={copiedKey === 'android-body'}
                      onCopy={() => copyText('android-body', androidPayload)}
                    />
                  </div>

                  <CalloutRail title="Automatic account matching" tone="sky">
                    Name your accounts in Budget Tracker with your bank/card name (e.g. <InlineCode>Revolut</InlineCode>, <InlineCode>N26 Personal</InlineCode>, <InlineCode>UBS</InlineCode>). When a notification arrives, the parser extracts the payment amount (ignoring trailing “your balance is…” text), detects the currency, matches the account, and updates its balance automatically.
                  </CalloutRail>
                </div>
              )}

              {phoneTab === 'ios' && (
                <div role="tabpanel" className="space-y-6">
                  <EditorialSteps
                    steps={[
                      <>Open <strong className="font-semibold text-foreground">Apple Shortcuts → Automation → + → Transaction</strong> (triggers automatically on Apple Pay / Wallet tap).</>,
                      <>Add action <strong className="font-semibold text-foreground">Get Contents of URL</strong> with Method <InlineCode>POST</InlineCode> and Request Body set to <InlineCode>JSON</InlineCode> (or <InlineCode>File</InlineCode>).</>,
                      <>Add header <InlineCode>Authorization: Bearer YOUR_TODOIST_API_TOKEN</InlineCode> and <InlineCode>Content-Type: application/json</InlineCode>.</>,
                      <>Use the URL and JSON payload below, mapping Shortcuts variables for Amount, Merchant, Card/Name, and Current Date:</>,
                    ]}
                  />

                  <div className="space-y-4">
                    <CodeBlock
                      label="Request URL (POST)"
                      value={TODOIST_TASKS_ENDPOINT}
                      copied={copiedKey === 'ios-url'}
                      onCopy={() => copyText('ios-url', TODOIST_TASKS_ENDPOINT)}
                    />
                    <CodeBlock
                      label="JSON Body (Apple Shortcuts)"
                      value={iosPayload}
                      copied={copiedKey === 'ios-body'}
                      onCopy={() => copyText('ios-body', iosPayload)}
                    />
                  </div>
                </div>
              )}

              {phoneTab === 'manual' && (
                <div role="tabpanel" className="space-y-6">
                  <p className="text-[15px] leading-[1.7] text-foreground/80">
                    You can also add a task manually to your Todoist <InlineCode>Budget Inbox</InlineCode> project from any phone or watch using simple shorthand:
                  </p>

                  <div className="divide-y divide-border/70 border-y border-border/70">
                    {[
                      { cmd: 'exp 12.50 coffee', desc: `Expense in ${baseCurrency}` },
                      { cmd: 'exp 14.90 EUR Esselunga', desc: 'Expense with explicit currency' },
                      { cmd: 'rev 2500 freelance client', desc: 'Revenue' },
                      { cmd: 'inv 500 ETF monthly', desc: 'Investment' },
                    ].map((row) => (
                      <div key={row.cmd} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <code className="font-mono text-sm font-medium text-foreground">
                          {row.cmd}
                        </code>
                        <span className="text-sm text-muted-foreground flex items-center gap-2">
                          <ArrowRight className="h-3.5 w-3.5 hidden sm:inline opacity-60" />
                          {row.desc}
                        </span>
                      </div>
                    ))}
                  </div>

                  <CalloutRail tone="neutral">
                    Even pasting a raw bank notification string directly into a Todoist task works—Budget Tracker parses it automatically.
                  </CalloutRail>
                </div>
              )}
            </div>
          </section>

          {/* ── CHAPTER 03: RECEIPT PHOTOS, SCREENSHOTS & EMAIL SYNC ─────── */}
          <section id="email-sync" className="scroll-mt-24 py-16 space-y-8">
            <ChapterHeader
              number="03"
              title="Receipt Photos, Screenshots & Email Sync"
              lead={
                <>
                  Capture expenses from paper receipt photos, pasted screenshots (<InlineCode>⌘V</InlineCode>), or email receipts—locally with zero accounts (via Paired Phone, Bookmarklet, Share Sheet, or Paste / <InlineCode>.eml</InlineCode> drop) or hands-free via iOS Shortcuts &amp; Android MacroDroid.
                </>
              }
              status={<StatusPill tone="emerald">100% Free &amp; Private</StatusPill>}
            />

            <EmailCapturePathsGraphic />

            <div className="space-y-6 pt-2">
              <UnderlineTabs<EmailTab>
                ariaLabel="Email receipt import method"
                value={emailTab}
                onChange={setEmailTab}
                options={[
                  { id: 'local', label: 'Instant Local', meta: 'No Accounts' },
                  { id: 'ios-email', label: 'iOS Auto-Sync', meta: 'iOS 17+' },
                  { id: 'android-email', label: 'Android Auto-Sync', meta: 'MacroDroid' },
                ]}
              />

              {/* Tab 1: Instant Local */}
              {emailTab === 'local' && (
                <div role="tabpanel" className="space-y-8">
                  {/* Option A: Featured Bookmarklet Strip */}
                  <div className="border-y border-border/80 bg-muted/25 -mx-2 px-5 py-6 flex flex-col md:flex-row md:items-center justify-between gap-5 rounded-lg">
                    <div className="space-y-1.5 max-w-xl">
                      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground flex items-center gap-1.5">
                        <Bookmark className="h-3.5 w-3.5 text-primary" />
                        Option A · 1-Click Desktop Bookmarklet
                      </p>
                      <h3 className="text-base font-semibold text-foreground">
                        Works with Gmail, Outlook, iCloud, or any checkout page
                      </h3>
                      <p className="text-[15px] leading-[1.65] text-foreground/80">
                        Drag this button to your browser’s bookmarks bar. Whenever you’re viewing a receipt email (or checkout page), click it to parse &amp; auto-add the expense locally via <InlineCode>#import=</InlineCode> (never sent to any server).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <a
                        ref={bookmarkletRef}
                        onClick={(e) => {
                          e.preventDefault();
                          toast.info('Drag this button onto your bookmarks bar, then click it on any receipt email!');
                        }}
                        draggable
                        className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm cursor-grab active:cursor-grabbing select-none"
                      >
                        <Receipt className="h-4 w-4" />
                        Log Receipt
                      </a>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1.5"
                        onClick={() => copyText('bookmarklet', bookmarkletCode)}
                      >
                        {copiedKey === 'bookmarklet' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        Copy Code
                      </Button>
                    </div>
                  </div>

                  {/* Options B & C side-by-side */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                    <div className="space-y-4">
                      <div>
                        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                          Option B · Mobile Share Sheet
                        </p>
                        <h3 className="text-base font-semibold text-foreground mt-1">
                          Android &amp; iOS Share Menu
                        </h3>
                      </div>
                      <ul className="space-y-3 text-[15px] leading-[1.7] text-foreground/80">
                        <li>
                          <strong className="font-semibold text-foreground">Android (HTTPS PWA Share Target):</strong> Install the published HTTPS app in Chrome (<em>Add to Home screen</em>). Share any <strong className="font-semibold text-foreground">receipt photo, payment screenshot, or email text</strong> directly via <strong className="font-semibold text-foreground">Share → Budget Tracker</strong>—the Service Worker stages images &amp; text straight into Quick Capture.
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">iPhone (Vault Folder Share Sheet — Recommended):</strong> Create an Apple Shortcut enabled for <em>Show in Share Sheet</em> (Images, Text, PDFs) with one action: <strong className="font-semibold text-foreground">Save File</strong> into <InlineCode>iCloud Drive/BudgetTracker/inbox/</InlineCode>. Works even when your laptop is asleep.
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">iPhone (Browser-only alternative):</strong> Without a Vault Folder, use <strong className="font-semibold text-foreground">URL Encode</strong> (Shortcut Input) → <strong className="font-semibold text-foreground">Open URLs</strong> with:
                        </li>
                      </ul>
                      <CodeBlock
                        label="iOS Local Share URL"
                        value={iosShareSheetUrl}
                        copied={copiedKey === 'ios-share-url'}
                        onCopy={() => copyText('ios-share-url', iosShareSheetUrl)}
                      />
                    </div>

                    <div className="space-y-4">
                      <div>
                        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                          Option C · Desktop Drop &amp; Screenshot Paste
                        </p>
                        <h3 className="text-base font-semibold text-foreground mt-1">
                          Drop Receipt Photo, Paste Screenshot (<InlineCode>⌘V</InlineCode>), or Drop <InlineCode>.eml</InlineCode>
                        </h3>
                      </div>
                      <p className="text-[15px] leading-[1.7] text-foreground/80">
                        Open <strong className="font-semibold text-foreground">Transactions → Import Receipt</strong> to drop a receipt photo, press <InlineCode>⌘V</InlineCode> to paste any bank or email screenshot (parsed via Gemini Vision), paste raw email text, or drag-and-drop a saved <InlineCode>.eml</InlineCode> file.
                      </p>
                      <CalloutRail title="How it parses" tone="emerald">
                        Text &amp; <InlineCode>.eml</InlineCode> parse locally (anchoring on <InlineCode>Total</InlineCode> / <InlineCode>Amount Paid</InlineCode> / <InlineCode>Totale</InlineCode> lines and ignoring subtotals &amp; order numbers); photos &amp; screenshots use Gemini Vision first and automatically fall back to 100% local in-browser OCR if no AI key is set or you’re offline.
                      </CalloutRail>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: iOS Auto-Sync */}
              {emailTab === 'ios-email' && (
                <div role="tabpanel" className="space-y-6">
                  <p className="text-[15px] leading-[1.7] text-foreground/80">
                    Uses Apple’s built-in <strong className="font-semibold text-foreground">Email Automation</strong> (iOS 17+ runs automatically in the background without asking). For zero-account sync, save the email JSON directly into <InlineCode>BudgetTracker/inbox/</InlineCode> (see the OS-Pair Wizard in Chapter 02)—or use the Todoist HTTP steps below if you prefer a browser-agnostic bridge:
                  </p>

                  <EditorialSteps
                    steps={[
                      <>Make sure your Todoist Inbox is connected (see Prerequisite in Chapter 02 above) and your email account is added to the iPhone <strong className="font-semibold text-foreground">Mail</strong> app.</>,
                      <>Open <strong className="font-semibold text-foreground">Apple Shortcuts → Automation → + → Email</strong>.</>,
                      <>Set <strong className="font-semibold text-foreground">Subject Contains</strong> to <InlineCode>receipt</InlineCode> (you can add separate automations for <InlineCode>invoice</InlineCode>, <InlineCode>order</InlineCode>, or <InlineCode>payment</InlineCode>), choose <strong className="font-semibold text-foreground">Run Immediately</strong>, and tap <strong className="font-semibold text-foreground">Next → New Blank Automation</strong>.</>,
                      <>Add action <strong className="font-semibold text-foreground">Get Contents of URL</strong> → Method <InlineCode>POST</InlineCode> → add headers <InlineCode>Authorization: Bearer YOUR_TODOIST_API_TOKEN</InlineCode> and <InlineCode>Content-Type: application/json</InlineCode>.</>,
                      <>Set Request Body to <InlineCode>JSON</InlineCode> (or <InlineCode>File</InlineCode>) using the payload below, inserting the Shortcut Input variables for Sender, Subject, and Email Content:</>,
                    ]}
                  />

                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <CodeBlock
                        label="Request URL (POST)"
                        value={TODOIST_TASKS_ENDPOINT}
                        copied={copiedKey === 'ios-email-url'}
                        onCopy={() => copyText('ios-email-url', TODOIST_TASKS_ENDPOINT)}
                      />
                      <CodeBlock
                        label="HTTP Header"
                        value={authHeader}
                        copied={copiedKey === 'ios-email-header'}
                        onCopy={() => copyText('ios-email-header', authHeader)}
                      />
                    </div>
                    <CodeBlock
                      label="JSON Body (Apple Shortcuts Email Automation)"
                      value={iosEmailPayload}
                      copied={copiedKey === 'ios-email-body'}
                      onCopy={() => copyText('ios-email-body', iosEmailPayload)}
                    />
                  </div>

                  <CalloutRail title="Promo protection & cross-source deduplication" tone="emerald">
                    Budget Tracker ignores marketing decoys like <em>“Save $20 on your next order”</em> unless a real payment confirmation is present, and its SQLite <InlineCode>ingested_captures</InlineCode> table automatically skips duplicates if both an Apple Pay tap and an email receipt arrive within 15 minutes for the same purchase.
                  </CalloutRail>
                </div>
              )}

              {/* Tab 3: Android Auto-Sync */}
              {emailTab === 'android-email' && (
                <div role="tabpanel" className="space-y-10">
                  {/* Method A */}
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <p className="font-mono text-xs uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                          Method A · Easy (1 min, No App Password)
                        </p>
                        <h3 className="text-lg font-semibold text-foreground">
                          Mail Notifications
                        </h3>
                        <p className="text-[15px] leading-[1.65] text-foreground/80">
                          Intercepts Gmail / Outlook / Spark notifications containing receipt keywords or currency symbols.
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" onClick={handleDownloadEmailMacroDroid} className="gap-2 shrink-0">
                        <Download className="h-4 w-4" /> Download Email .macro
                      </Button>
                    </div>

                    <EditorialSteps
                      steps={[
                        <>In <strong className="font-semibold text-foreground">MacroDroid → Add Macro → Trigger</strong>, pick <em>Device Events → Notification → Notification Received</em> → select <strong className="font-semibold text-foreground">Gmail</strong> (or Outlook / Spark).</>,
                        <>Under <strong className="font-semibold text-foreground">Text Content</strong>, select <em>Matches (Regex)</em> and enter: <InlineCode>receipt|invoice|order|payment|fattura|ricevuta|quittung|rechnung|€|\$|CHF|£</InlineCode>.</>,
                        <>Add Action <em>Web Interactions → HTTP Request</em> → <InlineCode>POST</InlineCode> to Todoist with the header and JSON body below:</>,
                      ]}
                    />

                    <CodeBlock
                      label="JSON Body (Android Mail Notification)"
                      value={androidEmailNotifPayload}
                      copied={copiedKey === 'android-email-notif-body'}
                      onCopy={() => copyText('android-email-notif-body', androidEmailNotifPayload)}
                    />
                  </div>

                  {/* Method B */}
                  <div className="border-t border-border/80 pt-8 space-y-5">
                    <div className="space-y-1">
                      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                        Method B · Full Email Body (Advanced)
                      </p>
                      <h3 className="text-lg font-semibold text-foreground">
                        MacroDroid IMAP Trigger
                      </h3>
                      <p className="text-[15px] leading-[1.65] text-foreground/80">
                        Reads the entire email body directly in the background (even if notifications are muted or don’t show the total).
                      </p>
                    </div>

                    <EditorialSteps
                      steps={[
                        <>In <strong className="font-semibold text-foreground">MacroDroid → Add Macro → Trigger</strong>, pick <em>Connectivity → Email Received (IMAP)</em>.</>,
                        <>Enter your email address and an <strong className="font-semibold text-foreground">App Password</strong> (for Gmail: Google Account → Security → 2-Step Verification → App Passwords).</>,
                        <>Set <strong className="font-semibold text-foreground">Subject contains</strong> to <InlineCode>receipt</InlineCode> (or leave blank and let Budget Tracker’s built-in receipt filter handle it).</>,
                        <>Add Action <em>HTTP Request</em> (<InlineCode>POST</InlineCode> to <InlineCode>{TODOIST_TASKS_ENDPOINT}</InlineCode> with your Todoist <InlineCode>Authorization</InlineCode> header) and paste this JSON body:</>,
                      ]}
                    />

                    <CodeBlock
                      label="JSON Body (MacroDroid IMAP Trigger)"
                      value={androidEmailImapPayload}
                      copied={copiedKey === 'android-email-imap-body'}
                      onCopy={() => copyText('android-email-imap-body', androidEmailImapPayload)}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ── CHAPTER 04: SMART CATEGORIZATION, VISION & LIVE TESTER ──── */}
          <section id="ai-categorization" className="scroll-mt-24 py-16 space-y-8">
            <ChapterHeader
              number="04"
              title="Smart Categorization, Receipt Vision & Live Tester"
              lead={
                <>
                  100% local by default: offline keyword rules and in-browser <InlineCode>tesseract.js</InlineCode> OCR work with zero API keys. Optionally paste your own free Google AI Studio key (<InlineCode>{DEFAULT_AI_MODEL}</InlineCode>) in Settings for enhanced vision on handwritten/complex receipts and unknown merchants.
                </>
              }
              status={
                <StatusPill tone={byoAiActive ? 'indigo' : 'emerald'}>
                  {byoAiActive ? 'BYO Gemini Key Active' : '100% Local Mode (Keywords + Offline OCR)'}
                </StatusPill>
              }
            />

            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-10 items-start">
              <div className="space-y-6">
                <div className="space-y-5 divide-y divide-border/70">
                  <div className="pt-1 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Keywords first</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      Customize your own merchant keywords in <strong className="font-semibold text-foreground">Settings → Keywords</strong> for instant, offline categorization.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Local offline OCR + optional BYO Gemini Vision</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      Paper receipt photos and screenshots work out of the box using 100% on-device <InlineCode>tesseract.js</InlineCode> OCR. If you want higher accuracy on cluttered receipts or automatic classification of unfamiliar merchants, paste your own free Google AI Studio API key in <strong className="font-semibold text-foreground">Settings → Sync &amp; AI</strong>—your key is stored exclusively in your browser and never bundled into the public app.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Real-time playground</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      Open <strong className="font-semibold text-foreground">Settings → Sync &amp; AI</strong> and use the <strong className="font-semibold text-foreground">Real-Time AI &amp; Notification Tester</strong> to paste any merchant or sample Android/iOS notification and see the parsed amount, currency, matched account, and category immediately.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <Button variant="outline" size="sm" onClick={() => onOpenSettings('integrations')} className="gap-2">
                    <Sparkles className="h-4 w-4" /> Open Live AI Tester
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => onOpenSettings('categorization')} className="gap-2">
                    <RefreshCw className="h-4 w-4" /> Manage Keywords
                  </Button>
                </div>
              </div>

              <CategorizationCascadeGraphic aiModel={DEFAULT_AI_MODEL} />
            </div>
          </section>

          {/* ── CHAPTER 05: DATA PRIVACY, STORAGE & BACKUPS ──────────────── */}
          <section id="data-backups" className="scroll-mt-24 py-16 space-y-8">
            <ChapterHeader
              number="05"
              title="Data Privacy, Local Storage & Backups"
              lead="Your financial data never touches a developer backend server—it lives in local SQLite (IndexedDB) and optionally mirrors live to vault/budget.sqlite inside your own local or cloud-synced folder."
              status={
                <StatusPill tone={sync?.vaultStatus === 'connected' || persisted ? 'emerald' : 'amber'}>
                  {sync?.vaultStatus === 'connected'
                    ? `Disk Vault Active (${sync.vaultFolderName ?? 'Connected'})`
                    : persisted === null
                      ? 'Checking storage…'
                      : persisted
                        ? 'Persistent Browser Storage'
                        : 'Standard Browser Storage'}
                </StatusPill>
              }
            />

            <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-10 items-start">
              <LocalStorageVaultGraphic origin={currentOrigin} />

              <div className="space-y-6">
                <div className="space-y-5 divide-y divide-border/70">
                  <div className="pt-1 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Unified Disk Vault + IndexedDB mirror</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      On Chrome, Edge, Brave, or Arc, connecting a <strong className="font-semibold text-foreground">Vault Folder</strong> auto-saves <InlineCode>vault/budget.sqlite</InlineCode> on every edit (inside iCloud Drive, OneDrive, Google Drive, or Syncthing)—protecting against browser cache clears and letting you restore on another PC in 1 click. On Safari/Firefox, IndexedDB at <InlineCode>{currentOrigin}</InlineCode> remains your local database (bookmark the exact URL).
                    </p>
                  </div>

                  <div className="pt-5 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Multi-tab safe</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      Opening the app in multiple tabs automatically synchronizes changes across tabs instead of overwriting them.
                    </p>
                  </div>

                  <div className="pt-5 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Zero-server capture &amp; cross-source dedupe</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      QR pairing keeps your secret inside the URL fragment (<InlineCode>#pair=…</InlineCode>, never sent to any HTTP server) and streams captures device-to-device over WebRTC (phone sees only account names &amp; base currency—never balances or history). Vault <InlineCode>inbox/</InlineCode> files move to <InlineCode>processed/</InlineCode> (or <InlineCode>failed/</InlineCode> with an error note) and are tracked in SQLite’s <InlineCode>ingested_captures</InlineCode> table.
                    </p>
                  </div>

                  <div className="pt-5 space-y-1">
                    <h3 className="text-base font-semibold text-foreground">Backups recommended</h3>
                    <p className="text-[15px] leading-[1.7] text-foreground/80">
                      Export a <InlineCode>.json</InlineCode> backup regularly (and always before clearing browser site data or switching browsers/computers). You can also export raw <InlineCode>.sqlite</InlineCode> or <InlineCode>.csv</InlineCode> files.
                    </p>
                  </div>
                </div>

                <div className="pt-2">
                  <Button variant="outline" size="sm" onClick={() => onOpenSettings('data')} className="gap-2">
                    <Database className="h-4 w-4" /> Open Data &amp; Backup Settings
                  </Button>
                </div>
              </div>
            </div>
          </section>

          {/* ── CHAPTER 06 (BONUS): SHARING WITH A FRIEND ────────────────── */}
          <section id="share-with-friend" className="scroll-mt-24 pt-16 space-y-8">
            <ChapterHeader
              number="06"
              title="Bonus · Sharing Budget Tracker with a Friend"
              lead="Zero scripts or installs for your friends—host it once as a static page and send them one link."
              status={<StatusPill tone="neutral">Sharing Guide</StatusPill>}
            />

            <FriendShareFlowGraphic />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 pt-2">
              <div className="space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  What you do once
                </p>
                <EditorialSteps
                  steps={[
                    <>Push this repo to GitHub and enable <strong className="font-semibold text-foreground">Settings → Pages → Source: GitHub Actions</strong> (or publish <InlineCode>dist/</InlineCode> on Cloudflare Pages at $0).</>,
                    <>Zero API keys or secrets are bundled into the public build—every user’s keywords, parsers, and offline OCR work out of the box, and anyone who wants Gemini Vision pastes their own free Google AI Studio key in Settings.</>,
                    <>Send friends only the hosted HTTPS URL—never your own <InlineCode>.json</InlineCode> backup or <InlineCode>vault/budget.sqlite</InlineCode> (each person gets a completely private local database).</>,
                  ]}
                />
              </div>

              <div className="space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  What your friend does
                </p>
                <EditorialSteps
                  steps={[
                    <>Opens the HTTPS link on Mac or Windows (optionally clicks <em>Install App</em> in Chrome/Edge for a standalone window with zero unsigned-app security warnings) and completes the 3-step <strong className="font-semibold text-foreground">Welcome Wizard</strong>.</>,
                    <>Connects a <strong className="font-semibold text-foreground">Vault Folder</strong> (iCloud Drive, OneDrive, Google Drive, or Syncthing) so <InlineCode>vault/budget.sqlite</InlineCode> auto-saves to disk.</>,
                    <>Opens <strong className="font-semibold text-foreground inline-flex items-center gap-1 align-bottom"><Info className="h-3.5 w-3.5 inline" /> Info</strong> (this page) and picks their device pair (<InlineCode>Mac+iPhone</InlineCode>, <InlineCode>Win+iPhone</InlineCode>, <InlineCode>Win+Android</InlineCode>, or <InlineCode>Mac+Android</InlineCode>) for 2-minute Apple Pay, Google Wallet, Siri, screenshot, and QR Quick Capture setup.</>,
                  ]}
                />
              </div>
            </div>

            <CodeBlock
              label={isLocalhost ? 'Ready-to-send invite message (replace link once hosted)' : 'Ready-to-send invite message'}
              value={friendInviteMessage}
              copied={copiedKey === 'friend-invite'}
              onCopy={() => copyText('friend-invite', friendInviteMessage)}
            />
          </section>

          {/* ── CHAPTER 07: NEXT STEPS (GO-LIVE CHECKLIST) ──────────────── */}
          <section id="next-steps" className="scroll-mt-24 pt-16 space-y-8 border-t border-border/80 mt-16">
            <ChapterHeader
              number="07"
              title="Next Steps · Go-Live Checklist"
              lead="Follow these 4 steps to publish at $0 on HTTPS, bind your local/cloud Vault Folder, wire up your phone automations, and roll out cleanly to friends."
              status={
                <StatusPill tone={!isLocalhost && sync?.vaultStatus === 'connected' ? 'emerald' : 'amber'}>
                  {!isLocalhost && sync?.vaultStatus === 'connected' ? 'Live & Vault Connected' : 'Action Checklist'}
                </StatusPill>
              }
            />

            <div className="divide-y divide-border/80 border-y border-border/80">
              {/* Step 1: Publish to HTTPS */}
              <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  {!isLocalhost ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Step 01</span>
                      <h3 className="text-base font-semibold text-foreground">
                        Publish on GitHub Pages (HTTPS · $0 Forever)
                      </h3>
                      <StatusPill tone={!isLocalhost ? 'emerald' : 'amber'}>
                        {!isLocalhost ? 'Running on HTTPS' : 'Currently on localhost'}
                      </StatusPill>
                    </div>
                    <p className="text-sm leading-[1.65] text-foreground/80">
                      Push this repo to GitHub and enable <strong className="font-semibold text-foreground">Settings → Pages → Source: GitHub Actions</strong>. The included <InlineCode>.github/workflows/deploy.yml</InlineCode> publishes your static PWA with zero bundled API keys—unlocking offline Service Worker caching, Android <InlineCode>POST</InlineCode> screenshot sharing, Clipboard Paste, and a permanent URL for phones &amp; friends.
                    </p>
                  </div>
                </div>
              </div>

              {/* Step 2: Migrate Local Data & Connect Vault Folder */}
              <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  {sync?.vaultStatus === 'connected' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Step 02</span>
                      <h3 className="text-base font-semibold text-foreground">
                        Connect Your Synced Vault &amp; Inbox Folder
                      </h3>
                      <StatusPill tone={sync?.vaultStatus === 'connected' ? 'emerald' : 'neutral'}>
                        {sync?.vaultStatus === 'connected'
                          ? `Connected (${sync.vaultFolderName ?? 'Vault'})`
                          : 'Pending'}
                      </StatusPill>
                    </div>
                    <p className="text-sm leading-[1.65] text-foreground/80">
                      Open the published HTTPS URL in Chrome, Edge, Brave, or Arc on Mac or Windows and click <strong className="font-semibold text-foreground">Connect Vault Folder</strong> (e.g. <InlineCode>iCloud Drive/BudgetTracker/</InlineCode>, <InlineCode>OneDrive/BudgetTracker/</InlineCode>, <InlineCode>Google Drive/BudgetTracker/</InlineCode>, or <InlineCode>Syncthing/BudgetTracker/</InlineCode>).
                      {isLocalhost && (
                        <> If you already have live data here on <InlineCode>localhost</InlineCode>, export a <InlineCode>.json</InlineCode> backup first (or connect your Vault Folder here to write <InlineCode>vault/budget.sqlite</InlineCode>) and load it once on the HTTPS URL.</>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pt-1">
                  {sync && sync.vaultSupported && sync.vaultStatus !== 'connected' && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => void (sync.vaultStatus === 'needs_permission' ? sync.reconnectVault() : sync.connectVault())}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {sync.vaultStatus === 'needs_permission' ? 'Reconnect Vault' : 'Connect Vault'}
                    </Button>
                  )}
                  {isLocalhost && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5"
                      onClick={() => onOpenSettings('data')}
                    >
                      <Database className="h-3.5 w-3.5" />
                      Export Backup
                    </Button>
                  )}
                </div>
              </div>

              {/* Step 3: Set Up Phone Automations & Siri */}
              <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  {connectedPhones > 0 || todoistConnected ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Step 03</span>
                      <h3 className="text-base font-semibold text-foreground">
                        Configure Phone Automations, Siri &amp; Optional iCloud Shortcut Links
                      </h3>
                    </div>
                    <p className="text-sm leading-[1.65] text-foreground/80">
                      Use the <strong className="font-semibold text-foreground">OS-Pair Setup Wizard</strong> in Chapter 02 to set up Apple Pay, iOS Share Sheet (photos/screenshots/emails), and <strong className="font-semibold text-foreground">“Hey Siri, Log Expense”</strong> on iPhone—or import the pre-filled MacroDroid <InlineCode>.macro</InlineCode> files and install the HTTPS PWA Share Target on Android. Once you create the 3 Apple Shortcuts on your iPhone, you can copy their iCloud Share Links to give friends 1-tap shortcut installation.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5 shrink-0 sm:pt-1"
                  onClick={() => scrollToChapter('phone-sync')}
                >
                  <Rocket className="h-3.5 w-3.5" />
                  Open OS-Pair Wizard
                </Button>
              </div>

              {/* Step 4: Verify End-to-End & Share */}
              <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Step 04</span>
                      <h3 className="text-base font-semibold text-foreground">
                        Verify End-to-End &amp; Share With Friends
                      </h3>
                    </div>
                    <p className="text-sm leading-[1.65] text-foreground/80">
                      Test dropping a receipt photo or JSONL file into <InlineCode>inbox/</InlineCode> (confirm it imports into <strong className="font-semibold text-foreground">Transactions → Needs Review</strong> and moves to <InlineCode>processed/</InlineCode>), test QR Quick Capture over 5G, and send friends the invite message from Chapter 06.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 text-xs gap-1.5 shrink-0"
                  onClick={() => copyText('next-steps-invite', friendInviteMessage)}
                >
                  {copiedKey === 'next-steps-invite' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'next-steps-invite' ? 'Copied Invite' : 'Copy Friend Invite'}
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
