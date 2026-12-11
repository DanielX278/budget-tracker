import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  TODOIST_TASKS_ENDPOINT,
  buildAndroidEmailMacroDroidTemplateJson,
  buildAndroidFolderEmailMacroDroidTemplateJson,
  buildAndroidFolderMacroDroidTemplateJson,
  buildAndroidFolderScreenMacroDroidTemplateJson,
  buildAndroidTodoistScreenMacroDroidTemplateJson,
  buildIosFolderApplePayTemplate,
  buildIosFolderScreenTemplate,
  buildIosFolderSiriTemplate,
  buildIosScreenTodoistPayloadTemplate,
  buildIosShortcutPayloadTemplate,
  buildIosTodoistSiriPayloadTemplate,
  buildMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';
import { triggerFileDownload } from '@/lib/backup-utils';
import { isIosDevice, type DesktopSyncMetadata } from '@/lib/pairingStorage';

interface MobileSetupFilesModalProps {
  open: boolean;
  onClose: () => void;
  metadata: DesktopSyncMetadata | null;
  initialPlatform?: 'ios' | 'android';
}

const TODOIST_DEV_SETTINGS_URL = 'https://app.todoist.com/app/settings/integrations/developer';
const TODOIST_APP_URL = 'https://app.todoist.com/app/';

export function MobileSetupFilesModal({
  open,
  onClose,
  metadata,
  initialPlatform,
}: MobileSetupFilesModalProps) {
  const [platform, setPlatform] = useState<'ios' | 'android'>(() =>
    initialPlatform ?? (isIosDevice() ? 'ios' : 'android'),
  );
  const [channel, setChannel] = useState<'folder' | 'todoist'>('folder');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [localTodoistToken, setLocalTodoistToken] = useState('');
  const [localTodoistInboxId, setLocalTodoistInboxId] = useState('');

  useEffect(() => {
    if (open && initialPlatform) {
      setPlatform(initialPlatform);
    }
  }, [open, initialPlatform]);

  if (!open) return null;

  const syncedToken = metadata?.todoistToken?.trim() || '';
  const syncedInboxId = metadata?.todoistInboxId?.trim() || '';
  const effectiveToken = localTodoistToken.trim() || syncedToken;
  const effectiveInboxId = localTodoistInboxId.trim() || syncedInboxId;
  const hasTodoistCreds = Boolean(effectiveToken && effectiveInboxId);

  const bearerValue = `Bearer ${effectiveToken || 'YOUR_TODOIST_API_TOKEN'}`;

  const copyValue = (key: string, value: string, label: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      toast.success(`Copied ${label}`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }).catch(() => {
      toast.error('Could not copy to clipboard');
    });
  };

  const downloadFile = (filename: string, content: string, mime = 'application/json') => {
    triggerFileDownload(filename, content, mime);
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidPayments = () => {
    const content =
      channel === 'folder'
        ? buildAndroidFolderMacroDroidTemplateJson()
        : buildMacroDroidTemplateJson(effectiveToken, effectiveInboxId);
    const filename =
      channel === 'folder' ? 'android-folder-payments.macro' : 'android-todoist-sync.macro';
    downloadFile(filename, content, 'application/json');
  };

  const downloadAndroidEmails = () => {
    const content =
      channel === 'folder'
        ? buildAndroidFolderEmailMacroDroidTemplateJson()
        : buildAndroidEmailMacroDroidTemplateJson(effectiveToken, effectiveInboxId);
    const filename =
      channel === 'folder' ? 'android-folder-emails.macro' : 'android-email-sync.macro';
    downloadFile(filename, content, 'application/json');
  };

  const downloadAndroidScreen = () => {
    const content =
      channel === 'folder'
        ? buildAndroidFolderScreenMacroDroidTemplateJson()
        : buildAndroidTodoistScreenMacroDroidTemplateJson(effectiveToken, effectiveInboxId);
    const filename =
      channel === 'folder' ? 'android-folder-screen.macro' : 'android-todoist-screen.macro';
    downloadFile(filename, content, 'application/json');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-[0_24px_48px_-12px_rgba(22,24,29,0.22)] flex flex-col max-h-[88dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3.5 border-b border-border/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone className="h-4 w-4 text-foreground shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-semibold truncate">Setup Files &amp; Automations</h3>
              <p className="text-xs text-muted-foreground truncate">
                Download files &amp; templates right on your phone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card shrink-0"
            aria-label="Close setup files"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
          {/* Platform Switch */}
          <div className="grid grid-cols-2 gap-1 rounded-full bg-card p-1 text-xs">
            <button
              type="button"
              onClick={() => setPlatform('ios')}
              className={`min-h-9 rounded-full py-1.5 font-semibold transition-colors ${
                platform === 'ios'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              iPhone (Shortcuts)
            </button>
            <button
              type="button"
              onClick={() => setPlatform('android')}
              className={`min-h-9 rounded-full py-1.5 font-semibold transition-colors ${
                platform === 'android'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Android (MacroDroid)
            </button>
          </div>

          {/* Delivery Channel Switch (Alternatives) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
              <span className="font-medium">Delivery channel</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                Choose one
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-full bg-card p-1 text-xs">
              <button
                type="button"
                onClick={() => setChannel('folder')}
                className={`min-h-9 rounded-full py-1.5 font-semibold transition-colors ${
                  channel === 'folder'
                    ? 'bg-white text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Synced Folder
              </button>
              <button
                type="button"
                onClick={() => setChannel('todoist')}
                className={`min-h-9 rounded-full py-1.5 font-semibold transition-colors ${
                  channel === 'todoist'
                    ? 'bg-white text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Todoist Bridge
              </button>
            </div>
          </div>

          {/* Todoist credentials status when Todoist channel is selected */}
          {channel === 'todoist' && (
            <div className="rounded-2xl bg-card p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Todoist credentials</span>
                {hasTodoistCreds ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    {syncedToken && !localTodoistToken ? 'Synced from desktop' : 'Ready'}
                  </span>
                ) : (
                  <span className="text-[11px] text-amber-800 font-medium">
                    Not synced yet
                  </span>
                )}
              </div>

              {!hasTodoistCreds && (
                <>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Add your Todoist API Token &amp; Project ID on desktop (Settings → Sync) and reconnect, or paste them here to pre-fill downloads now:
                  </p>
                  <div className="space-y-1.5">
                    <input
                      type="password"
                      value={localTodoistToken}
                      onChange={(e) => setLocalTodoistToken(e.target.value)}
                      placeholder="Todoist API Token"
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-foreground/40"
                    />
                    <input
                      type="text"
                      value={localTodoistInboxId}
                      onChange={(e) => setLocalTodoistInboxId(e.target.value)}
                      placeholder="Sync Inbox Project ID"
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-foreground/40"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-2 pt-0.5">
                <a
                  href={TODOIST_DEV_SETTINGS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:underline"
                >
                  API Token
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={TODOIST_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:underline"
                >
                  Open Todoist
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          {/* Android Downloads */}
          {platform === 'android' && (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Download directly onto your Android phone, then open <strong className="text-foreground">MacroDroid → Export / Import → Import</strong>.
              </p>

              <div className="rounded-2xl bg-card p-3.5 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Google Wallet &amp; Bank Notifications
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {channel === 'folder'
                      ? 'android-folder-payments.macro · Appends to synced inbox folder'
                      : 'android-todoist-sync.macro · Forwards to Todoist Sync Inbox'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadAndroidPayments}
                  className="w-full min-h-10 inline-flex items-center justify-center gap-1.5 rounded-full bg-foreground text-background hover:bg-foreground/90 py-2 px-3 text-xs font-semibold transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Payments .macro
                </button>
              </div>

              <div className="rounded-2xl bg-card p-3.5 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Email Receipt Notifications
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {channel === 'folder'
                      ? 'android-folder-emails.macro · Gmail/Outlook/Spark → inbox folder'
                      : 'android-email-sync.macro · Gmail/Outlook/Spark → Todoist'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadAndroidEmails}
                  className="w-full min-h-10 inline-flex items-center justify-center gap-1.5 rounded-full bg-white hover:bg-white/80 py-2 px-3 text-xs font-semibold text-foreground transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Emails .macro
                </button>
              </div>

              <div className="rounded-2xl bg-card p-3.5 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Read Screen (OCR)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {channel === 'folder'
                      ? 'android-folder-screen.macro · Quick Settings tile → Read Screen → inbox/'
                      : 'android-todoist-screen.macro · Quick Settings tile → Read Screen → Todoist'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadAndroidScreen}
                  className="w-full min-h-10 inline-flex items-center justify-center gap-1.5 rounded-full bg-white hover:bg-white/80 py-2 px-3 text-xs font-semibold text-foreground transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Read Screen .macro
                </button>
              </div>

              <div className="rounded-2xl bg-[#E6FAF6] p-3.5 space-y-1">
                <p className="text-xs font-semibold text-foreground">
                  Share screenshots, photos &amp; PDFs directly
                </p>
                <p className="text-[11px] text-foreground/75 leading-relaxed">
                  Install Quick Capture from Chrome (<strong className="text-foreground">Add to Home screen</strong>). Then tap <strong className="text-foreground">Share → Budget Tracker</strong> on any screenshot, receipt photo, PDF invoice, or <code className="font-mono">.eml</code> file.
                </p>
              </div>
            </div>
          )}

          {/* iPhone Downloads & Copyable Templates */}
          {platform === 'ios' && channel === 'folder' && (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Copy or save these templates on your iPhone to paste into <strong className="text-foreground">Apple Shortcuts</strong> (append into <code className="font-mono text-[11px]">iCloud Drive/BudgetTracker/inbox/</code>).
              </p>

              {[
                {
                  key: 'ios-ap',
                  title: 'Apple Pay Auto-Capture',
                  subtitle: 'Append to apple-pay.jsonl',
                  filename: 'iphone-apple-pay-template.txt',
                  mime: 'text/plain;charset=utf-8',
                  value: buildIosFolderApplePayTemplate(),
                },
                {
                  key: 'ios-siri',
                  title: 'Siri Voice (“Log Expense”)',
                  subtitle: 'Append to siri.jsonl',
                  filename: 'iphone-siri-template.txt',
                  mime: 'text/plain;charset=utf-8',
                  value: buildIosFolderSiriTemplate(),
                },
                {
                  key: 'ios-screen',
                  title: 'Screen Scraper (“Log Screen”)',
                  subtitle: 'Take Screenshot → Extract Text → Save File in inbox/',
                  filename: 'iphone-folder-screen-template.json',
                  mime: 'application/json',
                  value: buildIosFolderScreenTemplate(),
                },
              ].map((tpl) => (
                <div
                  key={tpl.key}
                  className="rounded-xl border border-border/80 bg-background p-3 space-y-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-foreground">{tpl.title}</p>
                    <p className="text-[11px] text-muted-foreground">{tpl.subtitle}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyValue(tpl.key, tpl.value, tpl.title)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground text-background hover:bg-foreground/90 py-1.5 px-2.5 text-xs font-medium transition-colors"
                    >
                      {copiedKey === tpl.key ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === tpl.key ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadFile(tpl.filename, tpl.value, tpl.mime)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/70 hover:bg-secondary py-1.5 px-2.5 text-xs font-medium text-secondary-foreground transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {platform === 'ios' && channel === 'todoist' && (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground leading-relaxed">
                In <strong className="text-foreground">Apple Shortcuts</strong>, use a <strong className="text-foreground">Text</strong> action for the JSON body, then <strong className="text-foreground">Get Contents of URL</strong> (POST, Request Body → File).
              </p>

              {[
                {
                  key: 'td-url',
                  title: '1. Request URL (POST)',
                  subtitle: TODOIST_TASKS_ENDPOINT,
                  value: TODOIST_TASKS_ENDPOINT,
                },
                {
                  key: 'td-auth',
                  title: '2. Authorization Header Value',
                  subtitle: 'Header key: Authorization',
                  value: bearerValue,
                },
                {
                  key: 'td-ap-body',
                  title: '3. Apple Pay JSON Body',
                  subtitle: 'Paste into Text action',
                  filename: 'iphone-todoist-shortcut-body.json',
                  value: buildIosShortcutPayloadTemplate(effectiveInboxId),
                },
                {
                  key: 'td-siri-body',
                  title: '4. Siri Voice JSON Body',
                  subtitle: '“Hey Siri, Log Expense”',
                  filename: 'iphone-todoist-siri-template.json',
                  value: buildIosTodoistSiriPayloadTemplate(effectiveInboxId),
                },
                {
                  key: 'td-screen-body',
                  title: '5. Screen Scraper JSON Body',
                  subtitle: '“Log Screen” (Request Body → JSON)',
                  filename: 'iphone-todoist-screen-template.json',
                  value: buildIosScreenTodoistPayloadTemplate(effectiveInboxId),
                },
              ].map((tpl) => (
                <div
                  key={tpl.key}
                  className="rounded-xl border border-border/80 bg-background p-3 space-y-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-foreground">{tpl.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{tpl.subtitle}</p>
                  </div>
                  <div className={`grid gap-1.5 ${tpl.filename ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <button
                      type="button"
                      onClick={() => copyValue(tpl.key, tpl.value, tpl.title)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-foreground text-background hover:bg-foreground/90 py-1.5 px-2.5 text-xs font-medium transition-colors"
                    >
                      {copiedKey === tpl.key ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === tpl.key ? 'Copied' : 'Copy'}
                    </button>
                    {tpl.filename && (
                      <button
                        type="button"
                        onClick={() => downloadFile(tpl.filename!, tpl.value, 'application/json')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/70 hover:bg-secondary py-1.5 px-2.5 text-xs font-medium text-secondary-foreground transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
