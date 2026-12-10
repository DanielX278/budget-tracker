import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  HelpCircle,
  Settings,
} from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import {
  readSetupOsSelection,
  usePhoneSetupChecklist,
  writeSetupOsSelection,
  type DesktopOs,
  type PhoneOs,
  type PhoneSetupItemId,
  type SetupOsSelection,
} from '@/lib/phoneSetupChecklist';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import {
  InfoHeroBanner,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import {
  SpaciousQrCaptureBlock,
  SpaciousVaultBlock,
} from '../InfoActionWidgets';
import {
  PhoneSyncTriggerGuides,
  type SyncDeliveryChannel,
} from './PhoneSyncTriggerGuides';
import { StarterKitCard } from './StarterKitCard';
import type { InfoPageId } from '../infoTypes';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

const TODOIST_DEV_SETTINGS_URL = 'https://app.todoist.com/app/settings/integrations/developer';
const TODOIST_APP_URL = 'https://app.todoist.com/app/';

interface PhoneSyncPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (next: T) => void;
  options: Array<SegmentedOption<T>>;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="inline-flex items-center rounded-xl bg-muted/75 p-1 border border-border/60"
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-all cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-background text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{opt.label}</span>
              {opt.hint && (
                <span className="text-[11px] font-normal text-muted-foreground/80">
                  ({opt.hint})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ChecklistRowProps {
  id: PhoneSetupItemId;
  checked: boolean;
  onToggle: () => void;
  label: string;
  targetSectionId: string;
  onJump: (sectionId: string) => void;
}

function ChecklistRow({
  id,
  checked,
  onToggle,
  label,
  targetSectionId,
  onJump,
}: ChecklistRowProps) {
  return (
    <div className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 -mx-2.5 hover:bg-muted/60 focus-within:bg-muted/60 transition-colors">
      <label
        htmlFor={`check-${id}`}
        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer select-none"
      >
        <Checkbox
          id={`check-${id}`}
          checked={checked}
          onCheckedChange={() => onToggle()}
        />
        <span
          className={cn(
            'text-[15px] leading-snug',
            checked
              ? 'text-muted-foreground line-through decoration-muted-foreground/50'
              : 'text-foreground/90',
          )}
        >
          {label}
        </span>
      </label>

      <button
        type="button"
        onClick={() => onJump(targetSectionId)}
        aria-label={`Jump to ${label} guide`}
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
      >
        <span>Guide</span>
        <ArrowDown className="h-3 w-3" />
      </button>
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  onJumpToChecklist,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onJumpToChecklist: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-6">
      <div className="space-y-2 max-w-2xl">
        <h2 className="text-[22px] sm:text-2xl font-semibold tracking-[-0.02em] leading-snug text-foreground">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[15.5px] sm:text-base leading-[1.7] text-muted-foreground">
            {subtitle}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={onJumpToChecklist}
        className="inline-flex items-center gap-1 self-start text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0 sm:mt-1.5"
      >
        <ArrowUp className="h-3.5 w-3.5" />
        <span>Checklist</span>
      </button>
    </div>
  );
}

export function PhoneSyncPage({
  onNavigate,
  onOpenSettings,
  phoneSyncState,
  connectedPhones,
  onPairingRegenerated,
  sync,
}: PhoneSyncPageProps) {
  const { baseCurrency } = useData();
  const { toggle, isChecked } = usePhoneSetupChecklist();
  const [os, setOs] = useState<SetupOsSelection>(() => readSetupOsSelection());

  const todoistToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistToken') || '' : '';
  const todoistInboxId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistInboxId') || '' : '';
  const todoistConfigured = Boolean(todoistToken.trim() && todoistInboxId.trim());
  const vaultSupported = sync ? sync.vaultSupported : true;
  const vaultConnected = sync?.vaultStatus === 'connected';

  const [channel, setChannel] = useState<SyncDeliveryChannel>(() => {
    if (!vaultSupported) return 'todoist';
    if (!vaultConnected && todoistConfigured) return 'todoist';
    return 'folder';
  });
  const [qrFaqOpen, setQrFaqOpen] = useState(false);
  const [shorthandOpen, setShorthandOpen] = useState(false);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const jumpToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setHighlightedSectionId(sectionId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSectionId((prev) => (prev === sectionId ? null : prev));
      highlightTimerRef.current = null;
    }, 1800);
  };

  const jumpToChecklist = () => {
    const el = document.getElementById('setup-checklist');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const updatePhoneOs = (phone: PhoneOs) => {
    const next = { ...os, phone };
    setOs(next);
    writeSetupOsSelection(next);
  };

  const updateDesktopOs = (desktop: DesktopOs) => {
    const next = { ...os, desktop };
    setOs(next);
    writeSetupOsSelection(next);
  };

  const qrDone = isChecked('qr-paired', connectedPhones > 0);
  const folderDone = vaultSupported ? isChecked('channel-folder', vaultConnected) : false;
  const todoistDone = isChecked('channel-todoist', todoistConfigured);
  const destinationDone = channel === 'folder' ? folderDone : todoistDone;

  const iosApplePayDone = isChecked('ios-apple-pay');
  const iosShareDone = isChecked('ios-share-sheet');
  const iosSiriDone = isChecked('ios-siri');
  const androidPayDone = isChecked('android-payments');
  const iosScreenDone = isChecked('ios-screen-capture');
  const autoEmailDone = isChecked('auto-email');

  const folderLabel =
    os.phone === 'ios'
      ? os.desktop === 'mac'
        ? 'iCloud Drive folder'
        : 'iCloud for Windows folder'
      : 'Synced folder (Syncthing, DriveSync, or OneSync)';

  const triggerChecklistItems: Array<{
    id: PhoneSetupItemId;
    label: string;
    checked: boolean;
    targetSectionId: string;
  }> =
    os.phone === 'ios'
      ? [
          {
            id: 'ios-apple-pay',
            label: 'Apple Pay card taps',
            checked: iosApplePayDone,
            targetSectionId: 'trigger-apple-pay',
          },
          {
            id: 'ios-screen-capture',
            label: 'Screen scraper (“Log Screen”)',
            checked: iosScreenDone,
            targetSectionId: 'trigger-screen-capture',
          },
          {
            id: 'ios-siri',
            label: 'Siri voice (“Log Expense”)',
            checked: iosSiriDone,
            targetSectionId: 'trigger-siri',
          },
          {
            id: 'ios-share-sheet',
            label: 'Share Sheet (screenshots & files)',
            checked: iosShareDone,
            targetSectionId: 'trigger-share-sheet',
          },
        ]
      : [
          {
            id: 'android-payments',
            label: 'Google Wallet & bank notifications',
            checked: androidPayDone,
            targetSectionId: 'trigger-android-payments',
          },
          {
            id: 'ios-screen-capture',
            label: 'Screen scraper (“Log Screen”)',
            checked: iosScreenDone,
            targetSectionId: 'trigger-screen-capture',
          },
        ];

  const totalChecklistCount = 2 + triggerChecklistItems.length;
  const doneChecklistCount =
    (qrDone ? 1 : 0) +
    (destinationDone ? 1 : 0) +
    triggerChecklistItems.filter((item) => item.checked).length;

  const statusTone =
    vaultConnected || connectedPhones > 0 || todoistConfigured ? 'emerald' : 'neutral';
  const statusLabel =
    vaultConnected
      ? `Synced folder connected (${sync?.vaultFolderName ?? 'Vault'})`
      : connectedPhones > 0
        ? `${connectedPhones} ${connectedPhones === 1 ? 'phone' : 'phones'} live`
        : todoistConfigured
          ? 'Todoist Bridge connected'
          : phoneSyncState === 'listening'
            ? 'QR ready to scan'
            : 'Ready to set up';

  return (
    <article className="space-y-12">
      {/* Hero + Page-wide Configuration Bar + Top Checklist */}
      <div className="space-y-6">
        <InfoHeroBanner
          topicId="phone-sync"
          title="Phone Sync"
          lead="Log expenses on the go—scan a QR code for cash & paper receipts, or set up hands-free sync for automatic card taps and emails."
          status={<InfoLiveStatus tone={statusTone}>{statusLabel}</InfoLiveStatus>}
        />

        {/* Single page-wide configuration bar */}
        <div
          aria-label="Sync setup preferences"
          className="rounded-2xl border border-border/70 bg-muted/20 px-4 py-3.5 sm:px-5 sm:py-4 flex flex-wrap items-end gap-x-6 gap-y-3.5"
        >
          <SegmentedControl<PhoneOs>
            label="Phone"
            value={os.phone}
            onChange={updatePhoneOs}
            options={[
              { value: 'ios', label: 'iPhone' },
              { value: 'android', label: 'Android' },
            ]}
          />

          <SegmentedControl<DesktopOs>
            label="Computer"
            value={os.desktop}
            onChange={updateDesktopOs}
            options={[
              { value: 'mac', label: 'Mac' },
              { value: 'win', label: 'Windows' },
            ]}
          />

          <SegmentedControl<SyncDeliveryChannel>
            label="Hands-free sync"
            value={channel}
            onChange={setChannel}
            options={[
              {
                value: 'folder',
                label: 'Synced Folder',
                hint: vaultSupported ? undefined : 'Chrome / Edge',
              },
              {
                value: 'todoist',
                label: 'Todoist',
              },
            ]}
          />
        </div>

        {/* Ready-Made Starter Kit (fast path) */}
        <StarterKitCard
          phoneOs={os.phone}
          desktopOs={os.desktop}
          channel={channel}
          todoistToken={todoistToken}
          todoistInboxId={todoistInboxId}
          onOpenSyncSettings={() => onOpenSettings('sync')}
        />

        {/* Setup Checklist (Top of page, hover-to-jump) */}
        <section
          id="setup-checklist"
          aria-label="Setup checklist"
          className="scroll-mt-24 rounded-2xl border border-border/70 bg-muted/25 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Setup checklist
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Track your progress or hover any item to jump to the full step-by-step instructions and customization reference below.
              </p>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium tabular-nums',
                doneChecklistCount === totalChecklistCount
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-background/80 border border-border/70 text-muted-foreground',
              )}
            >
              {doneChecklistCount === totalChecklistCount && (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {doneChecklistCount} of {totalChecklistCount} done
            </span>
          </div>

          <div className="space-y-5">
            {/* Manual */}
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Manual
              </p>
              <ChecklistRow
                id="qr-paired"
                checked={qrDone}
                onToggle={() => toggle('qr-paired', !qrDone)}
                label={
                  os.phone === 'android'
                    ? 'Quick Capture QR (cash, receipts & Share menu)'
                    : 'Quick Capture QR (cash & paper receipts)'
                }
                targetSectionId="quick-capture"
                onJump={jumpToSection}
              />
            </div>

            {/* Automatic — Step 1 (Destination) */}
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Automatic · Step 1 — Destination
              </p>
              {channel === 'folder' ? (
                <ChecklistRow
                  id="channel-folder"
                  checked={folderDone}
                  onToggle={() => toggle('channel-folder', !folderDone)}
                  label={folderLabel}
                  targetSectionId="sync-destination"
                  onJump={jumpToSection}
                />
              ) : (
                <ChecklistRow
                  id="channel-todoist"
                  checked={todoistDone}
                  onToggle={() => toggle('channel-todoist', !todoistDone)}
                  label="Todoist inbox"
                  targetSectionId="sync-destination"
                  onJump={jumpToSection}
                />
              )}
            </div>

            {/* Automatic — Step 2 (Phone triggers) */}
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Automatic · Step 2 — {os.phone === 'ios' ? 'iPhone' : 'Android'} triggers
              </p>
              <div className="space-y-0.5">
                {triggerChecklistItems.map((item) => (
                  <ChecklistRow
                    key={item.id}
                    id={item.id}
                    checked={item.checked}
                    onToggle={() => toggle(item.id, !item.checked)}
                    label={item.label}
                    targetSectionId={item.targetSectionId}
                    onJump={jumpToSection}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Section 1: Quick Capture (Manual & Receipts) */}
      <section
        id="quick-capture"
        className={cn(
          'scroll-mt-24 space-y-6 rounded-2xl -mx-3 px-3 py-3 sm:-mx-4 sm:px-4 sm:py-4 transition-all duration-500 ring-2',
          highlightedSectionId === 'quick-capture'
            ? 'ring-sky-500/45 bg-sky-500/[0.05]'
            : 'ring-transparent',
        )}
      >
        <SectionHeader
          title="Quick Capture (Manual & Receipts)"
          subtitle={
            os.phone === 'android'
              ? 'Best for cash, paper receipts, screenshots, and the Android Share menu. Works offline and needs zero accounts.'
              : 'Best for cash, paper receipts, and screenshots. Works offline and needs zero accounts.'
          }
          onJumpToChecklist={jumpToChecklist}
        />

        <SpaciousQrCaptureBlock
          connectionState={phoneSyncState}
          connectedPhones={connectedPhones}
          onPairingRegenerated={onPairingRegenerated}
        />

        {/* Quiet inline disclosure for QR pairing FAQ */}
        <div className="pt-1">
          <button
            type="button"
            aria-expanded={qrFaqOpen}
            onClick={() => setQrFaqOpen((v) => !v)}
            className="inline-flex items-center gap-2 text-[15px] font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4 cursor-pointer"
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            <span>How does private QR pairing work without an account?</span>
            <ChevronDown
              className={cn('h-4 w-4 transition-transform', qrFaqOpen && 'rotate-180')}
            />
          </button>

          {qrFaqOpen && (
            <div className="mt-4 rounded-2xl border border-border/60 bg-muted/25 p-5 sm:p-6 space-y-4 text-[15.5px] leading-[1.7] text-muted-foreground">
              <p>
                <strong className="font-semibold text-foreground">Like a private walkie-talkie:</strong>{' '}
                Scanning the QR hands your phone a secret channel directly through your camera—no email, no login, and no cloud database.
              </p>
              <p>
                <strong className="font-semibold text-foreground">Scan once, stays paired:</strong>{' '}
                Both devices save the channel locally, so they reconnect automatically after restarts and across Wi-Fi or 5G.
              </p>
              <p>
                <strong className="font-semibold text-foreground">Zero financial exposure:</strong>{' '}
                Your phone only sees your account names (like <em>Cash</em> or <em>Revolut</em>)—never your balances or transaction history.
              </p>
              <p className="text-sm pt-3 border-t border-border/60">
                You only need to rescan if you click <strong className="text-foreground">Reset QR</strong> on desktop, tap{' '}
                <strong className="text-foreground">Unpair</strong> on mobile, or switch browsers/devices.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Hands-Free Sync Destination */}
      <section
        id="sync-destination"
        className={cn(
          'scroll-mt-24 space-y-6 rounded-2xl -mx-3 px-3 py-3 sm:-mx-4 sm:px-4 sm:py-4 transition-all duration-500 ring-2',
          highlightedSectionId === 'sync-destination'
            ? 'ring-sky-500/45 bg-sky-500/[0.05]'
            : 'ring-transparent',
        )}
      >
        <SectionHeader
          title={
            channel === 'folder'
              ? 'Hands-Free Destination: Synced Folder'
              : 'Hands-Free Destination: Todoist'
          }
          subtitle={
            <>
              Where your phone drops automatic expenses even while your laptop is closed.{' '}
              <button
                type="button"
                onClick={() => setChannel(channel === 'folder' ? 'todoist' : 'folder')}
                className="font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4 cursor-pointer"
              >
                {channel === 'folder'
                  ? 'Prefer Todoist instead?'
                  : 'Prefer a Synced Folder instead?'}
              </button>
            </>
          }
          onJumpToChecklist={jumpToChecklist}
        />

        {channel === 'folder' && sync && (
          <SpaciousVaultBlock
            sync={sync}
            tintClass="bg-sky-500/[0.07] dark:bg-sky-400/[0.08]"
          />
        )}

        {channel === 'todoist' && (
          <div className="rounded-2xl bg-sky-500/[0.07] dark:bg-sky-400/[0.08] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <InfoLiveStatus tone={todoistConfigured ? 'emerald' : 'amber'}>
                {todoistConfigured
                  ? 'Todoist connected in Sync Settings'
                  : 'Add your free Todoist API Token & Project ID in Sync Settings'}
              </InfoLiveStatus>
              {todoistConfigured && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Templates pre-filled
                </span>
              )}
            </div>

            <ol className="list-decimal list-inside space-y-2.5 text-[15.5px] leading-[1.7] text-foreground/80">
              <li>
                In Todoist, create a project (e.g. <strong className="font-semibold text-foreground">Budget Sync Inbox</strong>) and copy its <strong className="font-semibold text-foreground">Project ID</strong> from the end of its web URL.
              </li>
              <li>
                Copy your personal <strong className="font-semibold text-foreground">API Token</strong> from Todoist Developer Settings.
              </li>
              <li>
                Paste both in Budget Tracker&apos;s <strong className="font-semibold text-foreground">Sync Settings</strong>. Every phone trigger below will auto-fill with your credentials.
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenSettings('sync')}
                className="gap-1.5"
              >
                <Settings className="h-3.5 w-3.5" />
                Open Sync Settings
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" asChild>
                <a href={TODOIST_DEV_SETTINGS_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Get API Token
                </a>
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" asChild>
                <a href={TODOIST_APP_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Todoist
                </a>
              </Button>
            </div>

            {/* Optional quiet quick-text shorthand reference */}
            <div className="pt-3 border-t border-sky-500/15">
              <button
                type="button"
                aria-expanded={shorthandOpen}
                onClick={() => setShorthandOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground/75 hover:text-foreground cursor-pointer"
              >
                <ChevronDown
                  className={cn('h-4 w-4 transition-transform', shorthandOpen && 'rotate-180')}
                />
                Bonus: log expenses directly as Todoist tasks (quick text shorthand)
              </button>
              {shorthandOpen && (
                <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
                  {[
                    { cmd: 'exp 12.50 coffee', desc: `Expense in ${baseCurrency}` },
                    { cmd: 'exp 14.90 EUR Esselunga', desc: 'Explicit currency' },
                    { cmd: 'rev 2500 freelance client', desc: 'Income' },
                    { cmd: 'inv 500 ETF monthly', desc: 'Investment' },
                  ].map((row) => (
                    <div
                      key={row.cmd}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                    >
                      <code className="font-mono font-medium text-foreground">{row.cmd}</code>
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <ArrowRight className="h-3.5 w-3.5 hidden sm:inline opacity-50" />
                        {row.desc}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Phone Triggers (all guides expanded inline) */}
      <section id="phone-triggers" className="scroll-mt-24 space-y-6">
        <SectionHeader
          title={`${os.phone === 'ios' ? 'iPhone' : 'Android'} Triggers`}
          subtitle={`Turn on whichever triggers you want—every guide below is already tailored for ${
            channel === 'folder' ? 'Synced Folder' : 'Todoist'
          } on ${os.desktop === 'mac' ? 'Mac' : 'Windows'}.`}
          onJumpToChecklist={jumpToChecklist}
        />

        <PhoneSyncTriggerGuides
          phoneOs={os.phone}
          desktopOs={os.desktop}
          channel={channel}
          todoistToken={todoistToken}
          todoistInboxId={todoistInboxId}
          highlightedSectionId={highlightedSectionId}
          onJumpToChecklist={jumpToChecklist}
          onOpenSyncSettings={() => onOpenSettings('sync')}
        />
      </section>

      <InfoNextCard currentId="phone-sync" onNavigate={onNavigate} />
    </article>
  );
}
