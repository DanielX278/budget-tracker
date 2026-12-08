import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import { UnderlineTabs } from '@/components/guide/GuidePrimitives';
import { cn } from '@/lib/utils';
import {
  InfoBlock,
  InfoHeroBanner,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import {
  SpaciousQrCaptureBlock,
  SpaciousVaultBlock,
} from '../InfoActionWidgets';
import type {
  SetupRecipeRequest,
  SyncDeliveryChannel,
} from '../SetupRecipeDialog';
import type { InfoPageId } from '../infoTypes';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

const TODOIST_DEV_SETTINGS_URL = 'https://app.todoist.com/app/settings/integrations/developer';
const TODOIST_APP_URL = 'https://app.todoist.com/app/';

interface PhoneSyncPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenRecipe: (request: SetupRecipeRequest) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
}

interface MinimalCheckRowProps {
  id: PhoneSetupItemId;
  checked: boolean;
  onToggle: () => void;
  label: string;
  dimmed?: boolean;
}

function MinimalCheckRow({
  id,
  checked,
  onToggle,
  label,
  dimmed = false,
}: MinimalCheckRowProps) {
  return (
    <div
      className={cn(
        'flex items-center py-1.5 transition-opacity',
        dimmed && 'opacity-45 hover:opacity-80',
      )}
    >
      <label
        htmlFor={`check-${id}`}
        className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer select-none"
      >
        <Checkbox
          id={`check-${id}`}
          checked={checked}
          onCheckedChange={() => onToggle()}
        />
        <span
          className={cn(
            'text-[14.5px] leading-snug',
            checked ? 'text-muted-foreground line-through decoration-muted-foreground/50' : 'text-foreground/90',
          )}
        >
          {label}
        </span>
      </label>
    </div>
  );
}

export function PhoneSyncPage({
  onNavigate,
  onOpenRecipe,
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

  const [bridgeTab, setBridgeTab] = useState<SyncDeliveryChannel>(() => {
    if (!vaultSupported) return 'todoist';
    if (!vaultConnected && todoistConfigured) return 'todoist';
    return 'folder';
  });
  const [shorthandOpen, setShorthandOpen] = useState(false);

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

  const iosApplePayDone = isChecked('ios-apple-pay');
  const iosShareDone = isChecked('ios-share-sheet');
  const iosSiriDone = isChecked('ios-siri');
  const androidPayDone = isChecked('android-payments');
  const autoEmailDone = isChecked('auto-email');

  const folderLabel =
    os.phone === 'ios'
      ? os.desktop === 'mac'
        ? 'iCloud Drive folder'
        : 'iCloud for Windows folder'
      : 'Synced folder (Syncthing, DriveSync, or OneSync)';

  const hasStep1 = folderDone || todoistDone;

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

  const openTrigger = (id: SetupRecipeRequest['id']) => {
    onOpenRecipe({ id, channel: bridgeTab, desktopOs: os.desktop });
  };

  const triggerGuides: Array<{
    id: SetupRecipeRequest['id'];
    title: string;
    subtitle: string;
  }> =
    os.phone === 'ios'
      ? [
          {
            id: 'ios-apple-pay',
            title: 'Apple Pay card taps',
            subtitle: 'Auto-log purchases whenever you tap your iPhone or Watch',
          },
          {
            id: 'ios-email',
            title: 'Email receipts',
            subtitle: 'Import emailed invoices automatically via iPhone Mail (iOS 17+)',
          },
          {
            id: 'ios-siri',
            title: 'Siri voice',
            subtitle: 'Dictate cash expenses hands-free (“Hey Siri, Log Expense”)',
          },
          {
            id: 'ios-share-sheet',
            title: 'Share Sheet',
            subtitle: 'Send receipt photos, screenshots, or PDFs from any app',
          },
        ]
      : [
          {
            id: 'android-payments',
            title: 'Google Wallet & bank notifications',
            subtitle: 'Pre-filled MacroDroid .macro file for card & bank alerts',
          },
          {
            id: 'android-email',
            title: 'Email receipts',
            subtitle: 'MacroDroid .macro file for Gmail, Outlook, Spark, or IMAP',
          },
        ];

  return (
    <article className="space-y-12">
      <div className="space-y-5">
        <InfoHeroBanner
          topicId="phone-sync"
          title="Phone Sync"
          lead="Log expenses on the go—scan a QR code for cash & paper receipts, or set up hands-free sync for automatic card taps and emails."
          status={<InfoLiveStatus tone={statusTone}>{statusLabel}</InfoLiveStatus>}
        />

        {/* Single page-wide OS selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
          <span>Tailoring instructions for:</span>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5" role="group" aria-label="Phone OS">
              <button
                type="button"
                onClick={() => updatePhoneOs('ios')}
                className={cn(
                  'cursor-pointer transition-colors',
                  os.phone === 'ios' ? 'text-foreground font-semibold underline underline-offset-4' : 'hover:text-foreground',
                )}
              >
                iPhone
              </button>
              <span className="opacity-40">/</span>
              <button
                type="button"
                onClick={() => updatePhoneOs('android')}
                className={cn(
                  'cursor-pointer transition-colors',
                  os.phone === 'android' ? 'text-foreground font-semibold underline underline-offset-4' : 'hover:text-foreground',
                )}
              >
                Android
              </button>
            </div>

            <span className="opacity-35">·</span>

            <div className="inline-flex items-center gap-1.5" role="group" aria-label="Desktop OS">
              <button
                type="button"
                onClick={() => updateDesktopOs('mac')}
                className={cn(
                  'cursor-pointer transition-colors',
                  os.desktop === 'mac' ? 'text-foreground font-semibold underline underline-offset-4' : 'hover:text-foreground',
                )}
              >
                Mac
              </button>
              <span className="opacity-40">/</span>
              <button
                type="button"
                onClick={() => updateDesktopOs('win')}
                className={cn(
                  'cursor-pointer transition-colors',
                  os.desktop === 'win' ? 'text-foreground font-semibold underline underline-offset-4' : 'hover:text-foreground',
                )}
              >
                Windows
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Section 1: Manual Quick Capture */}
      <InfoBlock
        id="quick-capture"
        title="Quick Capture (Manual & Receipts)"
        subtitle={
          os.phone === 'android'
            ? 'Best for cash, paper receipts, screenshots, and the Android Share menu. Works offline and needs zero accounts.'
            : 'Best for cash, paper receipts, and screenshots. Works offline and needs zero accounts.'
        }
      >
        <SpaciousQrCaptureBlock
          connectionState={phoneSyncState}
          connectedPhones={connectedPhones}
          onPairingRegenerated={onPairingRegenerated}
        />

        <button
          type="button"
          onClick={() => onOpenRecipe({ id: 'qr-faq' })}
          className="inline-flex items-center gap-2 text-[15px] font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4 cursor-pointer"
        >
          <HelpCircle className="h-4 w-4" />
          How does QR pairing work without an account?
        </button>
      </InfoBlock>

      {/* Section 2: Hands-Free Auto-Sync (2 clear steps) */}
      <InfoBlock
        id="hands-free-sync"
        title="Hands-Free Auto-Sync"
        subtitle="Runs automatically even while your laptop is closed. Pick one sync method below, then turn on whichever phone triggers you want."
      >
        {/* Step 1: Choose Synced Folder OR Todoist */}
        <div className="space-y-4">
          <p className="text-sm font-medium text-foreground">
            1. Connect where your phone sends expenses
          </p>

          <UnderlineTabs<SyncDeliveryChannel>
            ariaLabel="Hands-free sync method"
            value={bridgeTab}
            onChange={setBridgeTab}
            options={[
              {
                id: 'folder',
                label: 'Synced Folder',
                meta: vaultSupported ? 'Zero accounts' : 'Chrome / Edge',
              },
              {
                id: 'todoist',
                label: 'Todoist',
                meta: 'Any browser',
              },
            ]}
          />

          {bridgeTab === 'folder' && sync && (
            <SpaciousVaultBlock
              sync={sync}
              tintClass="bg-sky-500/[0.07] dark:bg-sky-400/[0.08]"
            />
          )}

          {bridgeTab === 'todoist' && (
            <div className="rounded-2xl bg-sky-500/[0.07] dark:bg-sky-400/[0.08] p-5 sm:p-6 space-y-4">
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

              <ol className="list-decimal list-inside space-y-1.5 text-[14.5px] leading-relaxed text-foreground/80">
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
              <div className="pt-2 border-t border-sky-500/15">
                <button
                  type="button"
                  onClick={() => setShorthandOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground/75 hover:text-foreground cursor-pointer"
                >
                  <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', shorthandOpen && 'rotate-180')} />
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
                      <div key={row.cmd} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                        <code className="font-mono font-medium text-foreground">{row.cmd}</code>
                        <span className="text-muted-foreground flex items-center gap-1.5">
                          <ArrowRight className="h-3 w-3 hidden sm:inline opacity-50" />
                          {row.desc}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Uniform OS-specific setup guide rows */}
        <div className="space-y-3 pt-2">
          <p className="text-sm font-medium text-foreground">
            2. Open setup guide for each {os.phone === 'ios' ? 'iPhone' : 'Android'} trigger{' '}
            <span className="font-normal text-muted-foreground">
              (via {bridgeTab === 'folder' ? 'Synced Folder' : 'Todoist'})
            </span>
          </p>

          <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-background overflow-hidden">
            {triggerGuides.map((guide) => (
              <button
                key={guide.id}
                type="button"
                onClick={() => openTrigger(guide.id)}
                className="group w-full px-4 py-3.5 text-left flex items-center justify-between gap-4 hover:bg-muted/45 transition-colors cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[14.5px] font-medium text-foreground leading-snug">
                    {guide.title}
                  </p>
                  <p className="text-xs text-muted-foreground leading-snug">
                    {guide.subtitle}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors shrink-0">
                  <span>Setup</span>
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </InfoBlock>

      {/* Section 3: Minimal pure progress checklist (bottom of page) */}
      <section
        id="setup-checklist"
        aria-label="Setup checklist"
        className="pt-8 border-t border-border/60 space-y-5"
      >
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          Setup checklist
        </h2>

        <div className="space-y-6">
          {/* Manual (standalone) */}
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Manual</p>
            <MinimalCheckRow
              id="qr-paired"
              checked={qrDone}
              onToggle={() => toggle('qr-paired', !qrDone)}
              label={
                os.phone === 'android'
                  ? 'Quick Capture QR (cash, receipts & Share menu)'
                  : 'Quick Capture QR (cash & paper receipts)'
              }
            />
          </div>

          {/* Automatic (2-step parent -> child) */}
          <div className="space-y-3">
            <p className="text-xs font-medium text-muted-foreground">Automatic</p>

            <div className="pl-2 space-y-4">
              {/* Step 1: Where your phone sends expenses */}
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  {vaultSupported
                    ? '1. Connect where your phone sends expenses (pick one):'
                    : '1. Connect where your phone sends expenses:'}
                </p>

                <div className="pl-3.5">
                  {vaultSupported && (
                    <>
                      <MinimalCheckRow
                        id="channel-folder"
                        checked={folderDone}
                        onToggle={() => toggle('channel-folder', !folderDone)}
                        label={folderLabel}
                        dimmed={!folderDone && todoistDone}
                      />
                      <div className="flex items-center gap-2 pl-6 py-0.5 text-[11px] text-muted-foreground/75 select-none">
                        <span className="h-px w-3.5 bg-border" />
                        <span>or</span>
                        <span className="h-px w-3.5 bg-border" />
                      </div>
                    </>
                  )}

                  <MinimalCheckRow
                    id="channel-todoist"
                    checked={todoistDone}
                    onToggle={() => toggle('channel-todoist', !todoistDone)}
                    label="Todoist"
                    dimmed={vaultSupported && !todoistDone && folderDone}
                  />
                </div>
              </div>

              {/* Step 2: Phone triggers that feed into Step 1 */}
              <div className={cn('space-y-1 transition-opacity', !hasStep1 && 'opacity-70 hover:opacity-100')}>
                <p className="text-xs text-muted-foreground">
                  2. Turn on phone triggers (uses step 1):
                </p>

                <div className="ml-1.5 pl-3.5 border-l border-border/80">
                  {os.phone === 'ios' ? (
                    <>
                      <MinimalCheckRow
                        id="ios-apple-pay"
                        checked={iosApplePayDone}
                        onToggle={() => toggle('ios-apple-pay', !iosApplePayDone)}
                        label="Apple Pay card taps"
                      />
                      <MinimalCheckRow
                        id="auto-email"
                        checked={autoEmailDone}
                        onToggle={() => toggle('auto-email', !autoEmailDone)}
                        label="Email receipts"
                      />
                      <MinimalCheckRow
                        id="ios-siri"
                        checked={iosSiriDone}
                        onToggle={() => toggle('ios-siri', !iosSiriDone)}
                        label="Siri voice (“Log Expense”)"
                      />
                      <MinimalCheckRow
                        id="ios-share-sheet"
                        checked={iosShareDone}
                        onToggle={() => toggle('ios-share-sheet', !iosShareDone)}
                        label="Share Sheet (screenshots & files)"
                      />
                    </>
                  ) : (
                    <>
                      <MinimalCheckRow
                        id="android-payments"
                        checked={androidPayDone}
                        onToggle={() => toggle('android-payments', !androidPayDone)}
                        label="Google Wallet & bank notifications (.macro)"
                      />
                      <MinimalCheckRow
                        id="auto-email"
                        checked={autoEmailDone}
                        onToggle={() => toggle('auto-email', !autoEmailDone)}
                        label="Email receipts (.macro)"
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <InfoNextCard currentId="phone-sync" onNavigate={onNavigate} />
    </article>
  );
}
