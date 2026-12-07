import { useState } from 'react';
import { ArrowRight, Download, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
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
  buildMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';
import { triggerFileDownload } from '@/lib/backup';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UnderlineTabs } from '@/components/guide/GuidePrimitives';
import { InfoCodeBlock, InfoInlineCode } from './InfoPrimitives';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

export type SetupRecipeId =
  | 'iphone-auto'
  | 'android-auto'
  | 'auto-email'
  | 'todoist-fallback'
  | 'qr-faq';

interface SetupRecipeDialogProps {
  recipe: SetupRecipeId | null;
  onOpenChange: (open: boolean) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
}

const DIALOG_META: Record<SetupRecipeId, { title: string; desc: string }> = {
  'iphone-auto': {
    title: 'iPhone Hands-Free Setup',
    desc: 'Apple Shortcuts for Apple Pay taps, Share Sheet receipts, and Siri voice logging.',
  },
  'android-auto': {
    title: 'Android Hands-Free Setup',
    desc: 'Pre-filled MacroDroid files for Google Wallet & banking notifications plus native Share Sheet.',
  },
  'auto-email': {
    title: 'Automatic Email Receipt Sync',
    desc: 'Optional background capture for receipt emails on iPhone or Android.',
  },
  'todoist-fallback': {
    title: 'Todoist Bridge (Safari, Firefox & Shorthand)',
    desc: 'Browser-agnostic sync using a free Todoist project instead of a local folder.',
  },
  'qr-faq': {
    title: 'How Private QR Pairing Works',
    desc: 'No account, no cloud storage, and no need to rescan.',
  },
};

export function SetupRecipeDialog({
  recipe,
  onOpenChange,
  onOpenSettings,
}: SetupRecipeDialogProps) {
  const { baseCurrency } = useData();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [iphoneDesktop, setIphoneDesktop] = useState<'mac' | 'win'>('mac');
  const [androidMode, setAndroidMode] = useState<'folder' | 'todoist'>('folder');
  const [emailTab, setEmailTab] = useState<'ios' | 'android-notif' | 'android-imap'>('ios');
  const [todoistTab, setTodoistTab] = useState<'android' | 'ios' | 'shorthand'>('android');

  const todoistToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistToken') || '' : '';
  const todoistInboxId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistInboxId') || '' : '';

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost ? 'https://<your-username>.github.io/budget-tracker/' : currentAppUrl;

  const authHeader = `Authorization: Bearer ${todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN'}`;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const downloadAndroidPayments = (mode: 'folder' | 'todoist') => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderMacroDroidTemplateJson()
        : buildMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = mode === 'folder' ? 'android-folder-payments.macro' : 'android-todoist-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidEmails = (mode: 'folder' | 'todoist') => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderEmailMacroDroidTemplateJson()
        : buildAndroidEmailMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = mode === 'folder' ? 'android-folder-emails.macro' : 'android-email-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const meta = recipe ? DIALOG_META[recipe] : DIALOG_META['todoist-fallback'];
  const folderPath =
    iphoneDesktop === 'mac'
      ? 'iCloud Drive/BudgetTracker/inbox'
      : 'iCloud Drive/BudgetTracker/inbox (via iCloud for Windows)';

  return (
    <Dialog open={recipe !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="space-y-1.5 px-6 pt-6 pb-4 sm:px-7 sm:pt-7 border-b border-border/60 shrink-0 text-left">
          <DialogTitle className="text-xl font-semibold tracking-tight pr-6">{meta.title}</DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed">{meta.desc}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-w-0 px-6 py-5 sm:px-7">

        {/* 1. iPhone Hands-Free Setup */}
        {recipe === 'iphone-auto' && (
          <div className="space-y-7 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-500/[0.08] px-4 py-3">
              <span className="text-sm font-medium text-foreground">Your computer:</span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={iphoneDesktop === 'mac' ? 'default' : 'ghost'}
                  className="h-8 text-xs"
                  onClick={() => setIphoneDesktop('mac')}
                >
                  Mac
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={iphoneDesktop === 'win' ? 'default' : 'ghost'}
                  className="h-8 text-xs"
                  onClick={() => setIphoneDesktop('win')}
                >
                  Windows
                </Button>
              </div>
            </div>

            {/* Apple Pay */}
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-foreground">1. Apple Pay auto-capture</h3>
              <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                <li>Open <strong className="text-foreground">Apple Shortcuts → Automation → + → Transaction</strong> and choose <strong className="text-foreground">Run Immediately</strong>.</li>
                <li>Add <strong className="text-foreground">Text</strong> with the line below (replace bracketed tokens with Shortcut variables).</li>
                <li>Add <strong className="text-foreground">Append to Text File</strong> → <InfoInlineCode>{folderPath}</InfoInlineCode> → File: <InfoInlineCode>apple-pay.jsonl</InfoInlineCode>.</li>
              </ol>
              <InfoCodeBlock
                label="Apple Pay JSONL"
                value={buildIosFolderApplePayTemplate()}
                copied={copiedKey === 'ios-ap'}
                onCopy={() => copyText('ios-ap', buildIosFolderApplePayTemplate())}
              />
            </div>

            {/* Share Sheet */}
            <div className="space-y-3 pt-4 border-t border-border/70">
              <h3 className="text-base font-semibold text-foreground">2. Share Sheet (photos, screenshots &amp; emails)</h3>
              <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                <li>Create a Shortcut named <strong className="text-foreground">Send to Budget Tracker</strong> and enable <strong className="text-foreground">Show in Share Sheet</strong> (Images, Text, PDFs).</li>
                <li>Add <strong className="text-foreground">Save File</strong> → Input: <em>Shortcut Input</em> → turn off <em>Ask Where to Save</em> → <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode>.</li>
              </ol>
              <InfoCodeBlock
                label="Browser-only Share URL (if you don't use a Synced Folder)"
                value={buildIosShareSheetUrlTemplate(currentAppUrl || shareUrl)}
                copied={copiedKey === 'ios-share-url'}
                onCopy={() => copyText('ios-share-url', buildIosShareSheetUrlTemplate(currentAppUrl || shareUrl))}
              />
            </div>

            {/* Siri */}
            <div className="space-y-3 pt-4 border-t border-border/70">
              <h3 className="text-base font-semibold text-foreground">3. Siri voice (&ldquo;Hey Siri, Log Expense&rdquo;)</h3>
              <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                <li>Create a Shortcut named <strong className="text-foreground">Log Expense</strong> with <strong className="text-foreground">Ask for Input</strong> (e.g. <em>&ldquo;12.50 coffee cash&rdquo;</em>).</li>
                <li>Add <strong className="text-foreground">Text</strong> using the template below, then <strong className="text-foreground">Append to Text File</strong> → <InfoInlineCode>BudgetTracker/inbox/siri.jsonl</InfoInlineCode>.</li>
              </ol>
              <InfoCodeBlock
                label="Siri JSONL"
                value={buildIosFolderSiriTemplate()}
                copied={copiedKey === 'ios-siri'}
                onCopy={() => copyText('ios-siri', buildIosFolderSiriTemplate())}
              />
            </div>
          </div>
        )}

        {/* 2. Android Hands-Free Setup */}
        {recipe === 'android-auto' && (
          <div className="space-y-6 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-500/[0.08] px-4 py-3">
              <span className="text-sm font-medium text-foreground">Delivery method:</span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={androidMode === 'folder' ? 'default' : 'ghost'}
                  className="h-8 text-xs"
                  onClick={() => setAndroidMode('folder')}
                >
                  Synced Folder (Zero Accounts)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={androidMode === 'todoist' ? 'default' : 'ghost'}
                  className="h-8 text-xs"
                  onClick={() => setAndroidMode('todoist')}
                >
                  Todoist (1 App Only)
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-foreground">1. Google Wallet &amp; Bank Notifications</h3>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidPayments(androidMode)}>
                    <Download className="h-3.5 w-3.5" />
                    Payments .macro
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => downloadAndroidEmails(androidMode)}>
                    <Download className="h-3.5 w-3.5" />
                    Emails .macro
                  </Button>
                </div>
              </div>

              {androidMode === 'folder' ? (
                <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                  <li>Sync a <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode> folder with your PC/Mac using <strong className="text-foreground">Syncthing</strong>, <strong className="text-foreground">DriveSync</strong>, or <strong className="text-foreground">OneSync</strong>.</li>
                  <li>Install <strong className="text-foreground">MacroDroid</strong> (free on Google Play) and import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file.</li>
                  <li>Add your banking apps to the trigger and point <em>Write to File</em> at your synced <InfoInlineCode>inbox/</InfoInlineCode> folder.</li>
                </ol>
              ) : (
                <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                  <li>Add your free Todoist API token &amp; Project ID in Settings first so the downloaded macro is pre-filled.</li>
                  <li>Install <strong className="text-foreground">MacroDroid</strong> and import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file.</li>
                  <li>Add your banking apps to the notification trigger (Google Wallet &amp; Revolut are pre-selected).</li>
                </ol>
              )}
            </div>

            <div className="space-y-2 pt-4 border-t border-border/70">
              <h3 className="text-base font-semibold text-foreground">2. Native Android Share Menu</h3>
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                Open your hosted HTTPS link in Chrome and tap <strong className="text-foreground">Add to Home screen</strong>. Budget Tracker then appears natively when you tap <strong className="text-foreground">Share → Budget Tracker</strong> on any screenshot, photo, or email.
              </p>
            </div>
          </div>
        )}

        {/* 3. Automatic Email Receipt Sync */}
        {recipe === 'auto-email' && (
          <div className="space-y-6 pt-2">
            <UnderlineTabs<'ios' | 'android-notif' | 'android-imap'>
              ariaLabel="Automatic email method"
              value={emailTab}
              onChange={setEmailTab}
              options={[
                { id: 'ios', label: 'iPhone Mail', meta: 'iOS 17+' },
                { id: 'android-notif', label: 'Android Notifs', meta: 'Easy' },
                { id: 'android-imap', label: 'Android IMAP', meta: 'Full Body' },
              ]}
            />

            {emailTab === 'ios' && (
              <div className="space-y-4">
                <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                  <li>Open <strong className="text-foreground">Apple Shortcuts → Automation → + → Email</strong> and filter Subject Contains <InfoInlineCode>receipt</InfoInlineCode> (with <strong className="text-foreground">Run Immediately</strong>).</li>
                  <li><strong className="text-foreground">With Vault Folder:</strong> Save the JSON below into <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode>.</li>
                  <li><strong className="text-foreground">With Todoist:</strong> POST the Todoist JSON below to <InfoInlineCode>{TODOIST_TASKS_ENDPOINT}</InfoInlineCode>.</li>
                </ol>
                <InfoCodeBlock
                  label="Vault Folder Email JSON"
                  value={buildIosFolderEmailTemplate()}
                  copied={copiedKey === 'em-ios-folder'}
                  onCopy={() => copyText('em-ios-folder', buildIosFolderEmailTemplate())}
                />
                <InfoCodeBlock
                  label="Todoist HTTP Email JSON (optional)"
                  value={buildIosEmailShortcutPayloadTemplate(todoistInboxId)}
                  copied={copiedKey === 'em-ios-td'}
                  onCopy={() => copyText('em-ios-td', buildIosEmailShortcutPayloadTemplate(todoistInboxId))}
                />
              </div>
            )}

            {emailTab === 'android-notif' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[15px] text-muted-foreground">
                    Intercepts Gmail, Outlook, or Spark notifications with receipt keywords—no app password needed.
                  </p>
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidEmails('todoist')}>
                    <Download className="h-3.5 w-3.5" />
                    Download Email .macro
                  </Button>
                </div>
                <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                  <li>Trigger: <em>Notification Received</em> (Gmail / Outlook / Spark).</li>
                  <li>Regex filter: <InfoInlineCode>receipt|invoice|order|payment|fattura|ricevuta|quittung|rechnung|€|\$|CHF|£</InfoInlineCode></li>
                  <li>Action: <InfoInlineCode>POST</InfoInlineCode> to Todoist with your header and JSON below:</li>
                </ol>
                <InfoCodeBlock
                  label="JSON Body (Android Mail Notification)"
                  value={buildAndroidEmailNotificationPayloadTemplate(todoistInboxId)}
                  copied={copiedKey === 'em-an-notif'}
                  onCopy={() => copyText('em-an-notif', buildAndroidEmailNotificationPayloadTemplate(todoistInboxId))}
                />
              </div>
            )}

            {emailTab === 'android-imap' && (
              <div className="space-y-4">
                <ol className="list-decimal list-inside space-y-2 text-[15px] leading-relaxed text-muted-foreground">
                  <li>In MacroDroid, pick Trigger <em>Connectivity → Email Received (IMAP)</em> and enter your email + App Password.</li>
                  <li>Filter Subject Contains <InfoInlineCode>receipt</InfoInlineCode> (or leave blank to let Budget Tracker filter it).</li>
                  <li>Action: <InfoInlineCode>POST</InfoInlineCode> to <InfoInlineCode>{TODOIST_TASKS_ENDPOINT}</InfoInlineCode> with your Todoist Authorization header and JSON below:</li>
                </ol>
                <InfoCodeBlock
                  label="JSON Body (MacroDroid IMAP)"
                  value={buildAndroidEmailImapPayloadTemplate(todoistInboxId)}
                  copied={copiedKey === 'em-an-imap'}
                  onCopy={() => copyText('em-an-imap', buildAndroidEmailImapPayloadTemplate(todoistInboxId))}
                />
              </div>
            )}
          </div>
        )}

        {/* 4. Todoist Bridge Fallback */}
        {recipe === 'todoist-fallback' && (
          <div className="space-y-6 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
              <p className="text-sm text-muted-foreground">
                Add your free Todoist API Token &amp; Project ID first so templates below are pre-filled.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 shrink-0"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSettings('sync');
                }}
              >
                <Settings className="h-3.5 w-3.5" />
                Open Sync Settings
              </Button>
            </div>

            <UnderlineTabs<'android' | 'ios' | 'shorthand'>
              ariaLabel="Todoist platform"
              value={todoistTab}
              onChange={setTodoistTab}
              options={[
                { id: 'android', label: 'Android', meta: 'MacroDroid' },
                { id: 'ios', label: 'iPhone', meta: 'Shortcuts' },
                { id: 'shorthand', label: 'Quick Text', meta: 'Any Device' },
              ]}
            />

            {todoistTab === 'android' && (
              <div className="space-y-4">
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => downloadAndroidPayments('todoist')}>
                  <Download className="h-3.5 w-3.5" />
                  Download Pre-Filled .macro
                </Button>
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

            {todoistTab === 'ios' && (
              <div className="space-y-4">
                <InfoCodeBlock
                  label="Request URL (POST)"
                  value={TODOIST_TASKS_ENDPOINT}
                  copied={copiedKey === 'td-i-url'}
                  onCopy={() => copyText('td-i-url', TODOIST_TASKS_ENDPOINT)}
                />
                <InfoCodeBlock
                  label="HTTP Header"
                  value={authHeader}
                  copied={copiedKey === 'td-i-hdr'}
                  onCopy={() => copyText('td-i-hdr', authHeader)}
                />
                <InfoCodeBlock
                  label="JSON Body (Apple Shortcuts)"
                  value={buildIosShortcutPayloadTemplate(todoistInboxId)}
                  copied={copiedKey === 'td-i-body'}
                  onCopy={() => copyText('td-i-body', buildIosShortcutPayloadTemplate(todoistInboxId))}
                />
              </div>
            )}

            {todoistTab === 'shorthand' && (
              <div className="divide-y divide-border/70 border-y border-border/70">
                {[
                  { cmd: 'exp 12.50 coffee', desc: `Expense in ${baseCurrency}` },
                  { cmd: 'exp 14.90 EUR Esselunga', desc: 'Explicit currency' },
                  { cmd: 'rev 2500 freelance client', desc: 'Income' },
                  { cmd: 'inv 500 ETF monthly', desc: 'Investment' },
                ].map((row) => (
                  <div key={row.cmd} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <code className="font-mono text-sm font-medium text-foreground">{row.cmd}</code>
                    <span className="text-sm text-muted-foreground flex items-center gap-1.5">
                      <ArrowRight className="h-3.5 w-3.5 hidden sm:inline opacity-50" />
                      {row.desc}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. Private QR Pairing FAQ */}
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
