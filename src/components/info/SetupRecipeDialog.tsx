import { useState } from 'react';
import {
  ChevronDown,
  Download,
  Settings,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  TODOIST_TASKS_ENDPOINT,
  buildAndroidEmailImapPayloadTemplate,
  buildAndroidEmailMacroDroidTemplateJson,
  buildAndroidEmailNotificationPayloadTemplate,
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidMacroPayloadTemplate,
  buildIosEmailShortcutPayloadTemplate,
  buildIosFolderApplePayTemplate,
  buildIosFolderEmailTemplate,
  buildIosFolderSiriTemplate,
  buildIosShareSheetUrlTemplate,
  buildIosShortcutPayloadTemplate,
  buildIosTodoistSiriPayloadTemplate,
  buildMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';
import { triggerFileDownload } from '@/lib/backup-utils';
import type { DesktopOs } from '@/lib/phoneSetupChecklist';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UnderlineTabs } from '@/components/guide/GuidePrimitives';
import { cn } from '@/lib/utils';
import { InfoCodeBlock, InfoInlineCode } from './InfoPrimitives';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

export type SyncDeliveryChannel = 'folder' | 'todoist';

export type SetupRecipeId =
  | 'ios-apple-pay'
  | 'ios-share-sheet'
  | 'ios-siri'
  | 'ios-email'
  | 'android-payments'
  | 'android-email'
  | 'auto-email'
  | 'qr-faq';

export interface SetupRecipeRequest {
  id: SetupRecipeId;
  channel?: SyncDeliveryChannel;
  desktopOs?: DesktopOs;
}

interface SetupRecipeDialogProps {
  request: SetupRecipeRequest | null;
  onOpenChange: (open: boolean) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
}

const DIALOG_META: Record<SetupRecipeId, { title: string; desc: string }> = {
  'ios-apple-pay': {
    title: 'Apple Pay Auto-Capture (iPhone)',
    desc: 'Log every Apple Pay tap automatically using Apple Shortcuts.',
  },
  'ios-share-sheet': {
    title: 'Share Sheet Shortcut (iPhone)',
    desc: 'Send receipt photos, screenshots, emails, or PDFs to Budget Tracker from any app.',
  },
  'ios-siri': {
    title: 'Siri Voice Shortcut (iPhone)',
    desc: 'Dictate cash expenses hands-free with “Hey Siri, Log Expense”.',
  },
  'ios-email': {
    title: 'Automatic Email Receipts (iPhone Mail)',
    desc: 'Automatically capture receipt emails on iOS 17+. Duplicates with Apple Pay are skipped.',
  },
  'android-payments': {
    title: 'Google Wallet & Bank Notifications (Android)',
    desc: 'Import a pre-filled MacroDroid file to auto-log payment notifications.',
  },
  'android-email': {
    title: 'Automatic Email Receipts (Android)',
    desc: 'Auto-capture receipt emails via MacroDroid notification filter or IMAP.',
  },
  'auto-email': {
    title: 'Automatic Email Receipt Sync',
    desc: 'Optional background capture for receipt emails on iPhone or Android. Duplicates with card taps are skipped.',
  },
  'qr-faq': {
    title: 'How Private QR Pairing Works',
    desc: 'No account, no cloud storage, and no need to rescan.',
  },
};

function ChannelToggle({
  value,
  onChange,
}: {
  value: SyncDeliveryChannel;
  onChange: (next: SyncDeliveryChannel) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3.5 py-2.5">
      <span className="text-xs font-medium text-muted-foreground">Send via:</span>
      <div className="flex gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={value === 'folder' ? 'default' : 'ghost'}
          className="h-7 text-xs px-2.5"
          onClick={() => onChange('folder')}
        >
          Synced Folder
        </Button>
        <Button
          type="button"
          size="sm"
          variant={value === 'todoist' ? 'default' : 'ghost'}
          className="h-7 text-xs px-2.5"
          onClick={() => onChange('todoist')}
        >
          Todoist
        </Button>
      </div>
    </div>
  );
}

function MobileDownloadTip() {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-sky-500/[0.07] dark:bg-sky-400/[0.08] px-3.5 py-2.5 text-xs text-foreground/80">
      <Smartphone className="h-4 w-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
      <p className="leading-relaxed">
        <strong className="font-semibold text-foreground">On your phone?</strong> You can also download these files and copy templates directly on your phone inside{' '}
        <strong className="font-semibold text-foreground">Quick Capture → Settings (⚙)</strong>.
      </p>
    </div>
  );
}

function TodoistMissingBanner({
  onOpenSettings,
}: {
  onOpenSettings: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 text-xs">
      <span className="text-foreground/85">
        Add your Todoist API Token &amp; Project ID in Sync Settings first so everything below is pre-filled.
      </span>
      <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0" onClick={onOpenSettings}>
        <Settings className="h-3 w-3" />
        Sync Settings
      </Button>
    </div>
  );
}

export function SetupRecipeDialog({
  request,
  onOpenChange,
  onOpenSettings,
}: SetupRecipeDialogProps) {
  const recipe = request?.id ?? null;
  const [prevRequest, setPrevRequest] = useState<SetupRecipeRequest | null>(request);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [channel, setChannel] = useState<SyncDeliveryChannel>(request?.channel ?? 'folder');
  const [desktopOs, setDesktopOs] = useState<DesktopOs>(request?.desktopOs ?? 'mac');
  const [androidEmailMode, setAndroidEmailMode] = useState<'folder' | 'todoist' | 'imap'>(
    request?.channel === 'todoist' ? 'todoist' : 'folder',
  );
  const [autoEmailPlatform, setAutoEmailPlatform] = useState<'ios' | 'android'>('ios');
  const [showManualAndroidHttp, setShowManualAndroidHttp] = useState(false);

  if (request !== prevRequest) {
    setPrevRequest(request);
    if (request) {
      if (request.channel) {
        setChannel(request.channel);
        setAndroidEmailMode(request.channel === 'todoist' ? 'todoist' : 'folder');
      }
      if (request.desktopOs) {
        setDesktopOs(request.desktopOs);
      }
      setShowManualAndroidHttp(false);
    }
  }

  const todoistToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistToken') || '' : '';
  const todoistInboxId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistInboxId') || '' : '';
  const todoistReady = Boolean(todoistToken.trim() && todoistInboxId.trim());

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost ? 'https://<your-username>.github.io/budget-tracker/' : currentAppUrl;

  const bearerValue = `Bearer ${todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN'}`;
  const authHeader = `Authorization: ${bearerValue}`;

  const folderPath =
    desktopOs === 'mac'
      ? 'iCloud Drive/BudgetTracker/inbox'
      : 'iCloud Drive/BudgetTracker/inbox (via iCloud for Windows)';

  const openSyncSettings = () => {
    onOpenChange(false);
    onOpenSettings('sync');
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8') => {
    triggerFileDownload(filename, content, mime);
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidPayments = (mode: SyncDeliveryChannel) => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderMacroDroidTemplateJson()
        : buildMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = mode === 'folder' ? 'android-folder-payments.macro' : 'android-todoist-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidEmails = (mode: SyncDeliveryChannel) => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderEmailMacroDroidTemplateJson()
        : buildAndroidEmailMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = mode === 'folder' ? 'android-folder-emails.macro' : 'android-email-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const renderIosEmailContent = () => (
    <div className="space-y-4">
      <ChannelToggle value={channel} onChange={setChannel} />
      {channel === 'todoist' && !todoistReady && (
        <TodoistMissingBanner onOpenSettings={openSyncSettings} />
      )}
      <MobileDownloadTip />

      {channel === 'folder' ? (
        <>
          <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
            <li>
              Open <strong className="text-foreground">Apple Shortcuts → Automation → + → Email</strong>, filter Subject Contains{' '}
              <InfoInlineCode>receipt</InfoInlineCode>, and select <strong className="text-foreground">Run Immediately</strong>.
            </li>
            <li>
              Add a <strong className="text-foreground">Text</strong> action with the JSON below (replace bracketed tokens with Shortcut variables).
            </li>
            <li>
              Add <strong className="text-foreground">Save File</strong> → turn off <em>Ask Where to Save</em> →{' '}
              <InfoInlineCode>{folderPath}/</InfoInlineCode>.
            </li>
          </ol>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              downloadTextFile('iphone-folder-email-template.json', buildIosFolderEmailTemplate(), 'application/json')
            }
          >
            <Download className="h-3.5 w-3.5" />
            Download JSON Template
          </Button>
          <InfoCodeBlock
            label="Email Receipt JSON (Synced Folder)"
            value={buildIosFolderEmailTemplate()}
            copied={copiedKey === 'em-ios-folder'}
            onCopy={() => copyText('em-ios-folder', buildIosFolderEmailTemplate())}
          />
        </>
      ) : (
        <>
          <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
            <li>
              Open <strong className="text-foreground">Apple Shortcuts → Automation → + → Email</strong>, filter Subject Contains{' '}
              <InfoInlineCode>receipt</InfoInlineCode>, and select <strong className="text-foreground">Run Immediately</strong>.
            </li>
            <li>
              Add a <strong className="text-foreground">Text</strong> action with the JSON body below (replace bracketed placeholders with Shortcut variables).
            </li>
            <li>
              Add <strong className="text-foreground">Get Contents of URL</strong> → URL:{' '}
              <InfoInlineCode>{TODOIST_TASKS_ENDPOINT}</InfoInlineCode> → Method: <InfoInlineCode>POST</InfoInlineCode> → Headers:{' '}
              <InfoInlineCode>Authorization</InfoInlineCode> (Bearer value below) and <InfoInlineCode>Content-Type: application/json</InfoInlineCode> → Request Body:{' '}
              <InfoInlineCode>File</InfoInlineCode> (select the Text action).
            </li>
          </ol>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              downloadTextFile(
                'iphone-todoist-email-template.json',
                buildIosEmailShortcutPayloadTemplate(todoistInboxId),
                'application/json',
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Download JSON Template
          </Button>
          <InfoCodeBlock
            label="Authorization Header Value"
            value={bearerValue}
            copied={copiedKey === 'em-ios-td-hdr'}
            onCopy={() => copyText('em-ios-td-hdr', bearerValue)}
          />
          <InfoCodeBlock
            label="JSON Body (paste into Text action)"
            value={buildIosEmailShortcutPayloadTemplate(todoistInboxId)}
            copied={copiedKey === 'em-ios-td'}
            onCopy={() => copyText('em-ios-td', buildIosEmailShortcutPayloadTemplate(todoistInboxId))}
          />
        </>
      )}
    </div>
  );

  const renderAndroidEmailContent = () => (
    <div className="space-y-4">
      <UnderlineTabs<'folder' | 'todoist' | 'imap'>
        ariaLabel="Android email capture mode"
        value={androidEmailMode}
        onChange={setAndroidEmailMode}
        options={[
          { id: 'folder', label: 'Synced Folder', meta: '.macro' },
          { id: 'todoist', label: 'Todoist Notifs', meta: '.macro' },
          { id: 'imap', label: 'IMAP (Full Body)', meta: 'Todoist' },
        ]}
      />

      {androidEmailMode !== 'folder' && !todoistReady && (
        <TodoistMissingBanner onOpenSettings={openSyncSettings} />
      )}

      <MobileDownloadTip />

      {androidEmailMode === 'folder' && (
        <div className="space-y-4">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidEmails('folder')}>
            <Download className="h-3.5 w-3.5" />
            Download Synced Folder Email .macro
          </Button>
          <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
            <li>Install <strong className="text-foreground">MacroDroid</strong> (free on Google Play) and import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file.</li>
            <li>Gmail, Outlook, and Spark are pre-selected with receipt keyword filtering.</li>
            <li>Point the <em>Write to File</em> action at your synced <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode> folder.</li>
          </ol>
        </div>
      )}

      {androidEmailMode === 'todoist' && (
        <div className="space-y-4">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidEmails('todoist')}>
            <Download className="h-3.5 w-3.5" />
            Download Todoist Email .macro
          </Button>
          <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
            <li>Import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file into <strong className="text-foreground">MacroDroid</strong> — your Todoist token and project ID are already pre-filled.</li>
            <li>Intercepts Gmail, Outlook, or Spark notifications matching receipt keywords (no IMAP password needed).</li>
          </ol>
          <InfoCodeBlock
            label="JSON Body (reference)"
            value={buildAndroidEmailNotificationPayloadTemplate(todoistInboxId)}
            copied={copiedKey === 'em-an-notif'}
            onCopy={() => copyText('em-an-notif', buildAndroidEmailNotificationPayloadTemplate(todoistInboxId))}
          />
        </div>
      )}

      {androidEmailMode === 'imap' && (
        <div className="space-y-4">
          <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
            <li>In MacroDroid, pick Trigger <em>Connectivity → Email Received (IMAP)</em> and enter your email + App Password.</li>
            <li>Filter Subject Contains <InfoInlineCode>receipt</InfoInlineCode> (or leave blank to let Budget Tracker filter it).</li>
            <li>Action: <InfoInlineCode>POST</InfoInlineCode> to <InfoInlineCode>{TODOIST_TASKS_ENDPOINT}</InfoInlineCode> with your Authorization header and JSON below:</li>
          </ol>
          <InfoCodeBlock
            label="HTTP Header"
            value={authHeader}
            copied={copiedKey === 'em-an-imap-hdr'}
            onCopy={() => copyText('em-an-imap-hdr', authHeader)}
          />
          <InfoCodeBlock
            label="JSON Body (MacroDroid IMAP)"
            value={buildAndroidEmailImapPayloadTemplate(todoistInboxId)}
            copied={copiedKey === 'em-an-imap'}
            onCopy={() => copyText('em-an-imap', buildAndroidEmailImapPayloadTemplate(todoistInboxId))}
          />
        </div>
      )}
    </div>
  );

  const meta = recipe ? DIALOG_META[recipe] : DIALOG_META['ios-apple-pay'];

  return (
    <Dialog open={recipe !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="space-y-1.5 px-6 pt-6 pb-4 sm:px-7 sm:pt-7 border-b border-border/60 shrink-0 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight pr-6">{meta.title}</DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed">{meta.desc}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-w-0 px-6 py-5 sm:px-7">
          {/* 1. iPhone — Apple Pay */}
          {recipe === 'ios-apple-pay' && (
            <div className="space-y-5 pt-1">
              <ChannelToggle value={channel} onChange={setChannel} />
              {channel === 'todoist' && !todoistReady && (
                <TodoistMissingBanner onOpenSettings={openSyncSettings} />
              )}
              <MobileDownloadTip />

              {channel === 'folder' ? (
                <div className="space-y-4">
                  <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
                    <li>Open <strong className="text-foreground">Apple Shortcuts → Automation → + → Transaction</strong>, pick your cards, and choose <strong className="text-foreground">Run Immediately</strong>.</li>
                    <li>Add a <strong className="text-foreground">Text</strong> action with the line below (replace bracketed placeholders with the blue Shortcut variables).</li>
                    <li>Add <strong className="text-foreground">Append to Text File</strong> → <InfoInlineCode>{folderPath}</InfoInlineCode> → File: <InfoInlineCode>apple-pay.jsonl</InfoInlineCode>.</li>
                  </ol>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => downloadTextFile('iphone-apple-pay-template.txt', buildIosFolderApplePayTemplate())}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Template
                  </Button>
                  <InfoCodeBlock
                    label="Apple Pay JSONL (paste into Text action)"
                    value={buildIosFolderApplePayTemplate()}
                    copied={copiedKey === 'ios-ap'}
                    onCopy={() => copyText('ios-ap', buildIosFolderApplePayTemplate())}
                  />
                </div>
              ) : (
                <ol className="space-y-4 text-[14.5px] leading-relaxed text-muted-foreground">
                  <li>
                    <strong className="text-foreground">Step 1 — Create the Automation:</strong> Open{' '}
                    <strong className="text-foreground">Apple Shortcuts → Automation → + → Transaction</strong>, select your cards, and choose{' '}
                    <strong className="text-foreground">Run Immediately</strong>.
                  </li>
                  <li className="space-y-2">
                    <p>
                      <strong className="text-foreground">Step 2 — Add a &ldquo;Text&rdquo; action:</strong> Paste the JSON body below, then replace{' '}
                      <InfoInlineCode>[Amount]</InfoInlineCode>, <InfoInlineCode>[Merchant]</InfoInlineCode>,{' '}
                      <InfoInlineCode>[Card or Account]</InfoInlineCode>, and <InfoInlineCode>[Current Date ISO]</InfoInlineCode> with the blue Shortcut variables.
                    </p>
                    <InfoCodeBlock
                      label="JSON Body (paste into Text action)"
                      value={buildIosShortcutPayloadTemplate(todoistInboxId)}
                      copied={copiedKey === 'td-i-body'}
                      onCopy={() => copyText('td-i-body', buildIosShortcutPayloadTemplate(todoistInboxId))}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        downloadTextFile(
                          'iphone-todoist-shortcut-body.json',
                          buildIosShortcutPayloadTemplate(todoistInboxId),
                          'application/json',
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON Template
                    </Button>
                  </li>
                  <li className="space-y-2.5">
                    <p>
                      <strong className="text-foreground">Step 3 — Add &ldquo;Get Contents of URL&rdquo;:</strong> Paste the Request URL below, tap the arrow (<InfoInlineCode>&gt;</InfoInlineCode>) to expand, and set:
                    </p>
                    <InfoCodeBlock
                      label="Request URL"
                      value={TODOIST_TASKS_ENDPOINT}
                      copied={copiedKey === 'td-i-url'}
                      onCopy={() => copyText('td-i-url', TODOIST_TASKS_ENDPOINT)}
                    />
                    <ul className="list-disc list-inside space-y-1 text-[14px] pl-1">
                      <li><strong className="text-foreground">Method:</strong> <InfoInlineCode>POST</InfoInlineCode></li>
                      <li>
                        <strong className="text-foreground">Headers:</strong> key <InfoInlineCode>Authorization</InfoInlineCode> → value below; key{' '}
                        <InfoInlineCode>Content-Type</InfoInlineCode> → <InfoInlineCode>application/json</InfoInlineCode>
                      </li>
                      <li>
                        <strong className="text-foreground">Request Body:</strong> choose <InfoInlineCode>File</InfoInlineCode> and select the <strong className="text-foreground">Text</strong> action from Step 2.
                      </li>
                    </ul>
                    <InfoCodeBlock
                      label="Authorization Header Value (paste into Value box)"
                      value={bearerValue}
                      copied={copiedKey === 'td-i-hdr'}
                      onCopy={() => copyText('td-i-hdr', bearerValue)}
                    />
                  </li>
                </ol>
              )}
            </div>
          )}

          {/* 2. iPhone — Share Sheet */}
          {recipe === 'ios-share-sheet' && (
            <div className="space-y-5 pt-1">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-foreground">With Synced Folder (recommended)</h3>
                <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
                  <li>Create a Shortcut named <strong className="text-foreground">Send to Budget Tracker</strong> and enable <strong className="text-foreground">Show in Share Sheet</strong> (Images, Text, PDFs).</li>
                  <li>Add <strong className="text-foreground">Save File</strong> → Input: <em>Shortcut Input</em> → turn off <em>Ask Where to Save</em> → <InfoInlineCode>{folderPath}/</InfoInlineCode>.</li>
                </ol>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-border/60">
                <h3 className="text-sm font-semibold text-foreground">Without a Synced Folder (browser URL)</h3>
                <p className="text-sm text-muted-foreground">
                  Alternatively, use <strong className="text-foreground">URL Encode</strong> on Shortcut Input and <strong className="text-foreground">Open URLs</strong> with:
                </p>
                <InfoCodeBlock
                  label="Browser Share URL"
                  value={buildIosShareSheetUrlTemplate(currentAppUrl || shareUrl)}
                  copied={copiedKey === 'ios-share-url'}
                  onCopy={() => copyText('ios-share-url', buildIosShareSheetUrlTemplate(currentAppUrl || shareUrl))}
                />
              </div>
            </div>
          )}

          {/* 3. iPhone — Siri Voice */}
          {recipe === 'ios-siri' && (
            <div className="space-y-5 pt-1">
              <ChannelToggle value={channel} onChange={setChannel} />
              {channel === 'todoist' && !todoistReady && (
                <TodoistMissingBanner onOpenSettings={openSyncSettings} />
              )}
              <MobileDownloadTip />

              {channel === 'folder' ? (
                <div className="space-y-4">
                  <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
                    <li>Create a Shortcut named <strong className="text-foreground">Log Expense</strong> with <strong className="text-foreground">Ask for Input</strong> (e.g. <em>&ldquo;12.50 coffee cash&rdquo;</em>).</li>
                    <li>Add a <strong className="text-foreground">Text</strong> action using the template below (replace placeholders with the blue Shortcut variables).</li>
                    <li>Add <strong className="text-foreground">Append to Text File</strong> → <InfoInlineCode>{folderPath}</InfoInlineCode> → File: <InfoInlineCode>siri.jsonl</InfoInlineCode>.</li>
                  </ol>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => downloadTextFile('iphone-siri-template.txt', buildIosFolderSiriTemplate())}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Template
                  </Button>
                  <InfoCodeBlock
                    label="Siri JSONL (paste into Text action)"
                    value={buildIosFolderSiriTemplate()}
                    copied={copiedKey === 'ios-siri'}
                    onCopy={() => copyText('ios-siri', buildIosFolderSiriTemplate())}
                  />
                </div>
              ) : (
                <ol className="space-y-4 text-[14.5px] leading-relaxed text-muted-foreground">
                  <li>
                    <strong className="text-foreground">Step 1 — Create the Shortcut:</strong> Create a Shortcut named{' '}
                    <strong className="text-foreground">Log Expense</strong> and add an{' '}
                    <strong className="text-foreground">Ask for Input</strong> action (prompt: <em>&ldquo;What did you spend?&rdquo;</em>, e.g. <em>&ldquo;12.50 coffee cash&rdquo;</em>).
                  </li>
                  <li className="space-y-2">
                    <p>
                      <strong className="text-foreground">Step 2 — Add a &ldquo;Text&rdquo; action:</strong> Paste the JSON body below and replace{' '}
                      <InfoInlineCode>[Provided Input]</InfoInlineCode> and <InfoInlineCode>[Current Date ISO]</InfoInlineCode> with the blue Shortcut variables.
                    </p>
                    <InfoCodeBlock
                      label="JSON Body (paste into Text action)"
                      value={buildIosTodoistSiriPayloadTemplate(todoistInboxId)}
                      copied={copiedKey === 'td-siri-body'}
                      onCopy={() => copyText('td-siri-body', buildIosTodoistSiriPayloadTemplate(todoistInboxId))}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        downloadTextFile(
                          'iphone-todoist-siri-template.json',
                          buildIosTodoistSiriPayloadTemplate(todoistInboxId),
                          'application/json',
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON Template
                    </Button>
                  </li>
                  <li className="space-y-2.5">
                    <p>
                      <strong className="text-foreground">Step 3 — Add &ldquo;Get Contents of URL&rdquo;:</strong> Paste the Request URL below, tap the arrow (<InfoInlineCode>&gt;</InfoInlineCode>) to expand, and set:
                    </p>
                    <InfoCodeBlock
                      label="Request URL"
                      value={TODOIST_TASKS_ENDPOINT}
                      copied={copiedKey === 'td-siri-url'}
                      onCopy={() => copyText('td-siri-url', TODOIST_TASKS_ENDPOINT)}
                    />
                    <ul className="list-disc list-inside space-y-1 text-[14px] pl-1">
                      <li><strong className="text-foreground">Method:</strong> <InfoInlineCode>POST</InfoInlineCode></li>
                      <li>
                        <strong className="text-foreground">Headers:</strong> key <InfoInlineCode>Authorization</InfoInlineCode> → value below; key{' '}
                        <InfoInlineCode>Content-Type</InfoInlineCode> → <InfoInlineCode>application/json</InfoInlineCode>
                      </li>
                      <li>
                        <strong className="text-foreground">Request Body:</strong> choose <InfoInlineCode>File</InfoInlineCode> and select the <strong className="text-foreground">Text</strong> action from Step 2.
                      </li>
                    </ul>
                    <InfoCodeBlock
                      label="Authorization Header Value (paste into Value box)"
                      value={bearerValue}
                      copied={copiedKey === 'td-siri-hdr'}
                      onCopy={() => copyText('td-siri-hdr', bearerValue)}
                    />
                  </li>
                </ol>
              )}
            </div>
          )}

          {/* 4. iPhone — Email Receipts */}
          {recipe === 'ios-email' && <div className="pt-1">{renderIosEmailContent()}</div>}

          {/* 5. Android — Wallet & Bank Notifications */}
          {recipe === 'android-payments' && (
            <div className="space-y-5 pt-1">
              <ChannelToggle value={channel} onChange={setChannel} />
              {channel === 'todoist' && !todoistReady && (
                <TodoistMissingBanner onOpenSettings={openSyncSettings} />
              )}
              <MobileDownloadTip />

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidPayments(channel)}>
                  <Download className="h-3.5 w-3.5" />
                  Download Payments .macro
                </Button>
              </div>

              {channel === 'folder' ? (
                <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
                  <li>Sync a <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode> folder with your computer using <strong className="text-foreground">Syncthing</strong>, <strong className="text-foreground">DriveSync</strong>, or <strong className="text-foreground">OneSync</strong>.</li>
                  <li>Install <strong className="text-foreground">MacroDroid</strong> (free on Google Play) and import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file.</li>
                  <li>Add your banking apps to the trigger and point <em>Write to File</em> at your synced <InfoInlineCode>inbox/</InfoInlineCode> folder.</li>
                </ol>
              ) : (
                <div className="space-y-4">
                  <ol className="list-decimal list-inside space-y-2 text-[14.5px] leading-relaxed text-muted-foreground">
                    <li>Open <strong className="text-foreground">MacroDroid → Export / Import → Import</strong> and select the downloaded <InfoInlineCode>.macro</InfoInlineCode> file (pre-filled with your Todoist credentials).</li>
                    <li>Open the <em>Notification Received</em> trigger to add your banking apps (Google Wallet &amp; Revolut are pre-selected).</li>
                  </ol>

                  <div className="pt-2 border-t border-border/60">
                    <button
                      type="button"
                      onClick={() => setShowManualAndroidHttp((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showManualAndroidHttp && 'rotate-180')} />
                      {showManualAndroidHttp ? 'Hide manual HTTP fields' : 'Building the MacroDroid HTTP Request manually?'}
                    </button>
                    {showManualAndroidHttp && (
                      <div className="space-y-3 pt-3">
                        <InfoCodeBlock
                          label="Request URL (POST)"
                          value={TODOIST_TASKS_ENDPOINT}
                          copied={copiedKey === 'td-url'}
                          onCopy={() => copyText('td-url', TODOIST_TASKS_ENDPOINT)}
                        />
                        <InfoCodeBlock
                          label="HTTP Header"
                          value={authHeader}
                          copied={copiedKey === 'td-hdr'}
                          onCopy={() => copyText('td-hdr', authHeader)}
                        />
                        <InfoCodeBlock
                          label="JSON Body (MacroDroid)"
                          value={buildAndroidMacroPayloadTemplate(todoistInboxId)}
                          copied={copiedKey === 'td-a-body'}
                          onCopy={() => copyText('td-a-body', buildAndroidMacroPayloadTemplate(todoistInboxId))}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. Android — Email Receipts */}
          {recipe === 'android-email' && <div className="pt-1">{renderAndroidEmailContent()}</div>}

          {/* 7. Combined Email Receipts (opened from Receipts & Email page) */}
          {recipe === 'auto-email' && (
            <div className="space-y-5 pt-1">
              <UnderlineTabs<'ios' | 'android'>
                ariaLabel="Phone platform"
                value={autoEmailPlatform}
                onChange={setAutoEmailPlatform}
                options={[
                  { id: 'ios', label: 'iPhone', meta: 'iOS 17+ Mail' },
                  { id: 'android', label: 'Android', meta: 'MacroDroid' },
                ]}
              />
              {autoEmailPlatform === 'ios' ? renderIosEmailContent() : renderAndroidEmailContent()}
            </div>
          )}

          {/* 8. Private QR Pairing FAQ */}
          {recipe === 'qr-faq' && (
            <div className="space-y-5 pt-2 text-[15.5px] leading-[1.7] text-muted-foreground">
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
              <p className="text-sm pt-2 border-t border-border/70">
                You only need to rescan if you click <strong className="text-foreground">Reset QR</strong> on desktop, tap{' '}
                <strong className="text-foreground">Unpair</strong> on mobile, or switch browsers/devices.
              </p>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 sm:px-7 border-t border-border/60 flex justify-end shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
