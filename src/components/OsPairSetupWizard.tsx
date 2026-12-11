import { useState, useCallback } from 'react';
import {
  Copy,
  Check,
  Download,
  Smartphone,
  Mic,
  CreditCard,
  Share2,
  FolderSync,
  ScanText,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { triggerFileDownload } from '@/lib/backup';
import {
  TODOIST_TASKS_ENDPOINT,
  buildIosFolderApplePayTemplate,
  buildIosFolderSiriTemplate,
  buildIosFolderScreenTemplate,
  buildIosShortcutPayloadTemplate,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderScreenMacroDroidTemplateJson,
  buildMacroDroidTemplateJson,
  buildAndroidEmailMacroDroidTemplateJson,
  buildAndroidTodoistScreenMacroDroidTemplateJson,
  type OsPairId,
} from '@/lib/mobileSyncSetup';

interface OsPairSetupWizardProps {
  todoistToken?: string;
  todoistInboxId?: string;
  compact?: boolean;
}

const OS_PAIRS: Array<{ id: OsPairId; label: string; desktop: 'mac' | 'win'; phone: 'ios' | 'android'; folderHint: string }> = [
  { id: 'mac-ios', label: 'Mac + iPhone', desktop: 'mac', phone: 'ios', folderHint: 'iCloud Drive/BudgetTracker' },
  { id: 'win-ios', label: 'Windows + iPhone', desktop: 'win', phone: 'ios', folderHint: 'iCloud Drive (via iCloud for Windows) or Dropbox/BudgetTracker' },
  { id: 'win-android', label: 'Windows + Android', desktop: 'win', phone: 'android', folderHint: 'OneDrive / Google Drive / Syncthing → BudgetTracker' },
  { id: 'mac-android', label: 'Mac + Android', desktop: 'mac', phone: 'android', folderHint: 'Google Drive / Syncthing → BudgetTracker' },
];

function detectInitialOsPair(): OsPairId {
  if (typeof navigator === 'undefined') return 'mac-ios';
  const ua = navigator.userAgent.toLowerCase();
  const isWin = ua.includes('windows');
  return isWin ? 'win-ios' : 'mac-ios';
}

export function OsPairSetupWizard({
  todoistToken = '',
  todoistInboxId = '',
  compact = false,
}: OsPairSetupWizardProps) {
  const [pairId, setPairId] = useState<OsPairId>(detectInitialOsPair);
  const [androidMode, setAndroidMode] = useState<'folder' | 'todoist'>('folder');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activePair = OS_PAIRS.find(p => p.id === pairId) ?? OS_PAIRS[0];
  const isIos = activePair.phone === 'ios';

  const copyText = useCallback((key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 1800);
    });
  }, []);

  const downloadAndroidPayments = () => {
    const isFolder = androidMode === 'folder';
    const content = isFolder
      ? buildAndroidFolderMacroDroidTemplateJson()
      : buildMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = isFolder ? 'android-folder-payments.macro' : 'android-todoist-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidEmails = () => {
    const isFolder = androidMode === 'folder';
    const content = isFolder
      ? buildAndroidFolderEmailMacroDroidTemplateJson()
      : buildAndroidEmailMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = isFolder ? 'android-folder-emails.macro' : 'android-email-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidScreen = () => {
    const isFolder = androidMode === 'folder';
    const content = isFolder
      ? buildAndroidFolderScreenMacroDroidTemplateJson()
      : buildAndroidTodoistScreenMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename = isFolder ? 'android-folder-screen.macro' : 'android-todoist-screen.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const applePayJsonl = buildIosFolderApplePayTemplate();
  const siriJsonl = buildIosFolderSiriTemplate();
  const iosScreenJson = buildIosFolderScreenTemplate();
  const iosTodoistJson = buildIosShortcutPayloadTemplate(todoistInboxId);

  return (
    <div className="rounded-3xl bg-card p-5 space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-sm flex items-center gap-1.5">
            <Smartphone className="h-4 w-4 text-primary" />
            2-Minute Automatic Capture Setup (By Device Pair)
          </h3>
          <Badge variant="secondary" className="text-[11px] bg-white/85 border-0">
            Zero Server · $0 Forever
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Pick your desktop and phone below for tailored steps covering automatic card taps, receipts, screenshots, emails, and Siri.
        </p>

        {/* OS Pair Picker */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {OS_PAIRS.map((pair) => (
            <Button
              key={pair.id}
              type="button"
              size="sm"
              variant={pairId === pair.id ? 'default' : 'outline'}
              className="h-7 text-xs"
              onClick={() => setPairId(pair.id)}
            >
              {pair.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Synced Folder Hint */}
      <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs flex items-start gap-2">
        <FolderSync className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">
            Recommended Vault Folder for {activePair.label}:
          </p>
          <p className="text-muted-foreground text-[11px]">
            Connect <code className="font-mono text-foreground">{activePair.folderHint}</code> above (Chrome / Edge / Brave). All phone automations below drop files straight into its <code>inbox/</code> subfolder — no extra accounts or API keys needed.
          </p>
        </div>
      </div>

      {isIos ? (
        <div className="space-y-3.5 text-xs">
          {/* 1. Apple Pay Automation */}
          <div className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-1.5 text-foreground">
                <CreditCard className="h-3.5 w-3.5 text-primary" />
                1. Hands-Free Apple Pay Auto-Capture
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[11px] gap-1"
                onClick={() => copyText('ios-ap', applePayJsonl)}
              >
                {copiedKey === 'ios-ap' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                Copy JSONL
              </Button>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>Open <strong>Apple Shortcuts → Automation → + → Transaction</strong> (select your Apple Pay cards, enable <strong>Run Immediately</strong>).</li>
              <li>Add action <strong>Text</strong> and paste the single-line JSONL template below, replacing <code>[Amount]</code>, <code>[Merchant]</code>, <code>[Card or Pass]</code>, and <code>[Current Date ISO]</code> with Shortcut variables.</li>
              <li>Add action <strong>Append to Text File</strong> → Folder: <code>{activePair.desktop === 'mac' ? 'iCloud Drive/BudgetTracker/inbox' : 'iCloud Drive/BudgetTracker/inbox (or Dropbox)'}</code> → File Path: <code>apple-pay.jsonl</code>.</li>
            </ol>
            <pre className="rounded bg-muted/60 border p-2 text-[11px] overflow-x-auto font-mono">{applePayJsonl}</pre>
            {!compact && (
              <p className="text-[11px] text-muted-foreground">
                Using Safari on desktop instead? Swap step 3 for <strong>Get Contents of URL</strong> (<code>POST {TODOIST_TASKS_ENDPOINT}</code>) with{' '}
                <button
                  type="button"
                  onClick={() => copyText('ios-td', iosTodoistJson)}
                  className="text-primary underline underline-offset-2"
                >
                  {copiedKey === 'ios-td' ? 'copied Todoist JSON!' : 'Todoist JSON payload'}
                </button>.
              </p>
            )}
          </div>

          {/* 2. iOS Share Sheet (Screenshots, Receipts & Emails) */}
          <div className="rounded-lg border p-3 space-y-2">
            <div className="font-semibold flex items-center gap-1.5 text-foreground">
              <Share2 className="h-3.5 w-3.5 text-primary" />
              2. iOS Share Sheet (Screenshots, Receipt Photos &amp; Emails)
            </div>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>Create a new Shortcut named <strong>Send to Budget Tracker</strong> and enable <strong>Show in Share Sheet</strong> (accept: <em>Images, Text, PDFs, Rich Text</em>).</li>
              <li>Add action <strong>Save File</strong> → Input: <em>Shortcut Input</em> → toggle off <em>Ask Where to Save</em> → Destination: <code>BudgetTracker/inbox/</code>.</li>
              <li>Now tap <strong>Share → Send to Budget Tracker</strong> on any screenshot, photo, or email receipt — desktop auto-parses it (Gemini Vision if configured, else offline OCR) and archives to <code>processed/</code>.</li>
            </ol>
          </div>

          {/* 3. Siri Voice Logging */}
          <div className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-1.5 text-foreground">
                <Mic className="h-3.5 w-3.5 text-primary" />
                3. Siri Voice Logging (&ldquo;Hey Siri, Log Expense&rdquo;)
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[11px] gap-1"
                onClick={() => copyText('ios-siri', siriJsonl)}
              >
                {copiedKey === 'ios-siri' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                Copy JSONL
              </Button>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>Create a Shortcut named <strong>Log Expense</strong> (Siri automatically triggers any Shortcut by name — zero app overhead, works offline!).</li>
              <li>Add <strong>Ask for Input</strong> (Text: <em>&ldquo;How much and what for?&rdquo;</em>, e.g. say <em>&ldquo;12.50 coffee cash&rdquo;</em>).</li>
              <li>Add <strong>Text</strong> with the template below (bind <code>[Provided Input]</code> &amp; <code>[Current Date ISO]</code>), then <strong>Append to Text File</strong> → <code>BudgetTracker/inbox/siri.jsonl</code>.</li>
            </ol>
            <pre className="rounded bg-muted/60 border p-2 text-[11px] overflow-x-auto font-mono">{siriJsonl}</pre>
          </div>

          {/* 4. Optional 1-Tap Screen Scraper ("Log Screen") */}
          {!compact && (
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold flex items-center gap-1.5 text-foreground">
                  <ScanText className="h-3.5 w-3.5 text-primary" />
                  4. Optional: 1-Tap Screen Scraper (“Log Screen”)
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[11px] gap-1"
                  onClick={() => copyText('ios-screen', iosScreenJson)}
                >
                  {copiedKey === 'ios-screen' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  Copy JSON
                </Button>
              </div>
              <p className="text-muted-foreground">
                Create a <strong>Log Screen</strong> Shortcut: <strong>Take Screenshot</strong> → <strong>Extract Text from Image</strong> → <strong>Save File</strong> directly into <code>BudgetTracker/inbox/</code> (saves a <code>.txt</code> file, or wrap in a Dictionary for JSON). Bind it to <strong>Back Tap</strong> or the <strong>Action Button</strong> to scrape any email, flight booking, or checkout page in 1 tap.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3.5 text-xs">
          {/* Android Delivery Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">Android Async Transport:</span>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={androidMode === 'folder' ? 'default' : 'outline'}
                className="h-7 text-xs"
                onClick={() => setAndroidMode('folder')}
              >
                Synced Folder (Zero Accounts)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={androidMode === 'todoist' ? 'default' : 'outline'}
                className="h-7 text-xs"
                onClick={() => setAndroidMode('todoist')}
              >
                Todoist HTTP Bridge (1 App Only)
              </Button>
            </div>
          </div>

          {/* 1. Google Wallet & Bank Notifications */}
          <div className="rounded-lg border p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-1.5 text-foreground">
                <CreditCard className="h-3.5 w-3.5 text-primary" />
                1. Google Wallet &amp; Banking Notifications (MacroDroid)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant="secondary" className="h-7 text-xs gap-1" onClick={downloadAndroidPayments}>
                  <Download className="h-3 w-3" />
                  Payments .macro
                </Button>
                <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={downloadAndroidEmails}>
                  <Download className="h-3 w-3" />
                  Emails .macro
                </Button>
                <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={downloadAndroidScreen}>
                  <Download className="h-3 w-3" />
                  Read Screen .macro
                </Button>
              </div>
            </div>
            {androidMode === 'folder' ? (
              <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                <li>Sync a local Android folder (e.g. <code>BudgetTracker/inbox/</code>) with your {activePair.desktop === 'win' ? 'Windows PC' : 'Mac'} using <strong>Syncthing</strong> (free, P2P), <strong>DriveSync</strong>, or <strong>OneSync</strong>.</li>
                <li>Install <strong>MacroDroid</strong> (free on Google Play), import <code>android-folder-payments.macro</code> (and optionally <code>android-folder-emails.macro</code>).</li>
                <li>Open the macro&apos;s <strong>Notification Received</strong> trigger to add your bank apps, and point <strong>Write to File</strong> at your synced <code>inbox/</code> folder.</li>
              </ol>
            ) : (
              <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                <li>Enter your free Todoist API Token &amp; Inbox Project ID below first so the downloaded macro comes pre-filled.</li>
                <li>Install <strong>MacroDroid</strong> (free on Google Play) and import <code>android-todoist-sync.macro</code> (plus <code>android-email-sync.macro</code> for Gmail/Outlook receipts).</li>
                <li>Open the trigger to add your banking apps — Google Wallet &amp; Revolut are pre-selected. Works over 5G with zero folder-sync apps needed.</li>
              </ol>
            )}
          </div>

          {/* 2. Android Native Share Sheet (PWA POST Share Target) */}
          <div className="rounded-lg border p-3 space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5 text-foreground">
              <Share2 className="h-3.5 w-3.5 text-primary" />
              2. 1-Tap Screenshots, Receipt Photos, PDFs &amp; Emails (Android Share Sheet)
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Once published on HTTPS (GitHub Pages), scan the QR code in Chrome and tap <strong>Install / Add to Home Screen</strong>. <strong>Quick Capture</strong> registers as a native Android Share Target — tap <strong>Share → Budget Tracker</strong> on any receipt photo, bank screenshot, PDF invoice, or <code>.eml</code> file to queue &amp; parse it immediately!
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
