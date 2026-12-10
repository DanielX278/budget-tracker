import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowUp,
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
  buildIosFolderApplePayTemplate,
  buildIosFolderScreenTemplate,
  buildIosFolderSiriTemplate,
  buildIosScreenTodoistPayloadTemplate,
  buildIosShareSheetUrlTemplate,
  buildIosShortcutPayloadTemplate,
  buildIosTodoistSiriPayloadTemplate,
  buildMacroDroidTemplateJson,
} from '@/lib/mobileSyncSetup';
import { triggerFileDownload } from '@/lib/backup-utils';
import type { DesktopOs, PhoneOs } from '@/lib/phoneSetupChecklist';
import { Button } from '@/components/ui/button';
import { UnderlineTabs } from '@/components/guide/GuidePrimitives';
import { cn } from '@/lib/utils';
import { InfoCodeBlock, InfoInlineCode } from '../InfoPrimitives';
import {
  AndroidEmailDiagram,
  AndroidPaymentsDiagram,
  IosApplePayDiagram,
  IosScreenCaptureDiagram,
  IosShareSheetDiagram,
  IosSiriDiagram,
} from './PhoneSyncTriggerDiagrams';

export type SyncDeliveryChannel = 'folder' | 'todoist';

export interface PhoneSyncTriggerGuidesProps {
  phoneOs: PhoneOs;
  desktopOs: DesktopOs;
  channel: SyncDeliveryChannel;
  todoistToken: string;
  todoistInboxId: string;
  highlightedSectionId: string | null;
  onJumpToChecklist: () => void;
  onOpenSyncSettings: () => void;
}

function TriggerSection({
  id,
  title,
  subtitle,
  highlighted,
  onJumpToChecklist,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  highlighted: boolean;
  onJumpToChecklist: () => void;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        'scroll-mt-24 space-y-5 transition-all duration-500',
        highlighted && 'ring-2 ring-sky-500/40 bg-sky-500/[0.04] rounded-2xl p-5 -mx-5',
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h3 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h3>
          <p className="text-[15.5px] leading-relaxed text-muted-foreground">
            {subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onJumpToChecklist}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0 pt-1.5 cursor-pointer"
        >
          <ArrowUp className="h-3.5 w-3.5" />
          <span>Checklist</span>
        </button>
      </div>

      <div className="space-y-4">{children}</div>
    </section>
  );
}

function NumberedSteps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="space-y-4">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-3.5">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center font-mono text-xs font-semibold bg-foreground/[0.06] text-foreground/75 border border-border/70 mt-0.5 select-none"
          >
            {index + 1}
          </span>
          <div className="text-[15.5px] leading-[1.7] text-foreground/85 min-w-0 flex-1 space-y-3">
            {step}
          </div>
        </li>
      ))}
    </ol>
  );
}

function QuietDisclosure({
  open,
  onToggle,
  openLabel,
  closedLabel,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  openLabel: string;
  closedLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="pt-2 border-t border-border/50">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
      >
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        <span>{open ? openLabel : closedLabel}</span>
      </button>
      {open && <div className="pt-3.5 space-y-3.5">{children}</div>}
    </div>
  );
}

export function PhoneSyncTriggerGuides({
  phoneOs,
  desktopOs,
  channel,
  todoistToken,
  todoistInboxId,
  highlightedSectionId,
  onJumpToChecklist,
  onOpenSyncSettings,
}: PhoneSyncTriggerGuidesProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [androidTodoistEmailMode, setAndroidTodoistEmailMode] = useState<'notif' | 'imap'>('notif');
  const [showManualAndroidHttp, setShowManualAndroidHttp] = useState(false);
  const [showShareSheetAlt, setShowShareSheetAlt] = useState(false);
  const [showScreenJsonAlt, setShowScreenJsonAlt] = useState(false);

  const todoistReady = Boolean(todoistToken.trim() && todoistInboxId.trim());
  const bearerValue = `Bearer ${todoistToken.trim() || 'YOUR_TODOIST_API_TOKEN'}`;
  const authHeader = `Authorization: ${bearerValue}`;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost || !currentAppUrl
    ? 'https://<your-username>.github.io/budget-tracker/'
    : currentAppUrl;
  const shareSheetUrlTemplate = buildIosShareSheetUrlTemplate(shareUrl);

  const folderPath = 'iCloud Drive/BudgetTracker/inbox/';
  const folderPathNote = desktopOs === 'win' ? ' (via iCloud for Windows)' : '';

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const downloadTextFile = (
    filename: string,
    content: string,
    mime = 'text/plain;charset=utf-8',
  ) => {
    triggerFileDownload(filename, content, mime);
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidPayments = (mode: SyncDeliveryChannel) => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderMacroDroidTemplateJson()
        : buildMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename =
      mode === 'folder' ? 'android-folder-payments.macro' : 'android-todoist-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const downloadAndroidEmails = (mode: SyncDeliveryChannel) => {
    const content =
      mode === 'folder'
        ? buildAndroidFolderEmailMacroDroidTemplateJson()
        : buildAndroidEmailMacroDroidTemplateJson(todoistToken, todoistInboxId);
    const filename =
      mode === 'folder' ? 'android-folder-emails.macro' : 'android-email-sync.macro';
    triggerFileDownload(filename, content, 'application/json');
    toast.success(`Downloaded ${filename}`);
  };

  const iosApplePayFolderTemplate = buildIosFolderApplePayTemplate();
  const iosApplePayTodoistTemplate = buildIosShortcutPayloadTemplate(todoistInboxId);
  const iosScreenFolderTemplate = buildIosFolderScreenTemplate();
  const iosScreenTodoistTemplate = buildIosScreenTodoistPayloadTemplate(todoistInboxId);
  const iosSiriFolderTemplate = buildIosFolderSiriTemplate();
  const iosSiriTodoistTemplate = buildIosTodoistSiriPayloadTemplate(todoistInboxId);
  const androidPaymentsManualTemplate = buildAndroidMacroPayloadTemplate(todoistInboxId);
  const androidEmailNotifTemplate = buildAndroidEmailNotificationPayloadTemplate(todoistInboxId);
  const androidEmailImapTemplate = buildAndroidEmailImapPayloadTemplate(todoistInboxId);

  return (
    <div className="space-y-8">
      {/* Top banners (shown once for all triggers) */}
      <div className="space-y-3">
        {channel === 'todoist' && !todoistReady && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 text-sm">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p className="leading-relaxed text-foreground/85">
                Add your <strong className="font-semibold text-foreground">Todoist API Token</strong> &amp;{' '}
                <strong className="font-semibold text-foreground">Project ID</strong> in Sync Settings first so every template and header below is pre-filled.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 shrink-0"
              onClick={onOpenSyncSettings}
            >
              <Settings className="h-3.5 w-3.5" />
              Open Sync Settings
            </Button>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-2xl bg-sky-500/[0.07] dark:bg-sky-400/[0.08] px-4 py-3 text-sm text-foreground/80">
          <Smartphone className="h-4 w-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-foreground">Setting this up on your phone?</strong> You can also download these templates and copy payloads directly on mobile inside{' '}
            <strong className="font-semibold text-foreground">Quick Capture → Settings (⚙)</strong>.
          </p>
        </div>
      </div>

      {/* Trigger sections */}
      <div className="space-y-12">
        {phoneOs === 'ios' ? (
          <>
            {/* 1. iPhone — Apple Pay */}
            <TriggerSection
              id="trigger-apple-pay"
              title="Apple Pay card taps"
              subtitle="Log every Apple Pay purchase automatically when you tap your iPhone or Apple Watch."
              highlighted={highlightedSectionId === 'trigger-apple-pay'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <IosApplePayDiagram channel={channel} desktopOs={desktopOs} />
              {channel === 'folder' ? (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Open <strong className="font-semibold text-foreground">Apple Shortcuts → Automation → + → Transaction</strong>, pick your cards, and choose{' '}
                        <strong className="font-semibold text-foreground">Run Immediately</strong>.
                      </>,
                      <>
                        Add a <strong className="font-semibold text-foreground">Text</strong> action with the JSON template below (replace bracketed placeholders with the blue Shortcut variables).
                      </>,
                      <>
                        <p>
                          Add <strong className="font-semibold text-foreground">Save File</strong> → turn{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Ask Where to Save</em> and{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Overwrite If File Exists</em> → pick{' '}
                          <InfoInlineCode>{folderPath}</InfoInlineCode>
                          {folderPathNote}.
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Each tap saves its own new file—zero iCloud sync conflicts, and Budget Tracker moves it to{' '}
                          <InfoInlineCode className="text-[13px]">processed/</InfoInlineCode> automatically.
                        </p>
                      </>,
                    ]}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        downloadTextFile('apple-pay.json', iosApplePayFolderTemplate, 'application/json')
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON Template
                    </Button>
                  </div>
                  <InfoCodeBlock
                    label="Apple Pay JSON (paste into Text action)"
                    value={iosApplePayFolderTemplate}
                    copied={copiedKey === 'ios-ap-folder'}
                    onCopy={() => copyText('ios-ap-folder', iosApplePayFolderTemplate)}
                  />
                </>
              ) : (
                <NumberedSteps
                  steps={[
                    <>
                      Open <strong className="font-semibold text-foreground">Apple Shortcuts → Automation → + → Transaction</strong>, select your cards, and choose{' '}
                      <strong className="font-semibold text-foreground">Run Immediately</strong>.
                    </>,
                    <>
                      <p>
                        Add a <strong className="font-semibold text-foreground">Text</strong> action: paste the JSON body below, then replace{' '}
                        <InfoInlineCode>[Amount]</InfoInlineCode>,{' '}
                        <InfoInlineCode>[Merchant]</InfoInlineCode>,{' '}
                        <InfoInlineCode>[Card or Account]</InfoInlineCode>, and{' '}
                        <InfoInlineCode>[Current Date ISO]</InfoInlineCode> with the blue Shortcut variables.
                      </p>
                      <InfoCodeBlock
                        label="JSON Body (paste into Text action)"
                        value={iosApplePayTodoistTemplate}
                        copied={copiedKey === 'ios-ap-td-body'}
                        onCopy={() => copyText('ios-ap-td-body', iosApplePayTodoistTemplate)}
                      />
                      <div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          onClick={() =>
                            downloadTextFile(
                              'iphone-todoist-shortcut-body.json',
                              iosApplePayTodoistTemplate,
                              'application/json',
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download JSON Template
                        </Button>
                      </div>
                    </>,
                    <>
                      <p>
                        Add <strong className="font-semibold text-foreground">Get Contents of URL</strong>: paste the Request URL below, tap the arrow (<InfoInlineCode>&gt;</InfoInlineCode>) to expand, and configure:
                      </p>
                      <InfoCodeBlock
                        label="Request URL"
                        value={TODOIST_TASKS_ENDPOINT}
                        copied={copiedKey === 'ios-ap-td-url'}
                        onCopy={() => copyText('ios-ap-td-url', TODOIST_TASKS_ENDPOINT)}
                      />
                      <ul className="list-disc list-inside space-y-1.5 text-[15px] pl-1 text-foreground/80">
                        <li>
                          <strong className="font-semibold text-foreground">Method:</strong>{' '}
                          <InfoInlineCode>POST</InfoInlineCode>
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">Headers:</strong> key{' '}
                          <InfoInlineCode>Authorization</InfoInlineCode> → value below; key{' '}
                          <InfoInlineCode>Content-Type</InfoInlineCode> →{' '}
                          <InfoInlineCode>application/json</InfoInlineCode>
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">Request Body:</strong> choose{' '}
                          <InfoInlineCode>File</InfoInlineCode> and select the{' '}
                          <strong className="font-semibold text-foreground">Text</strong> action from Step 2.
                        </li>
                      </ul>
                      <InfoCodeBlock
                        label="Authorization Header Value (paste into Value box)"
                        value={bearerValue}
                        copied={copiedKey === 'ios-ap-td-hdr'}
                        onCopy={() => copyText('ios-ap-td-hdr', bearerValue)}
                      />
                    </>,
                  ]}
                />
              )}
            </TriggerSection>

            {/* 2. iPhone — 1-Tap Screen Scraper */}
            <TriggerSection
              id="trigger-screen-capture"
              title="Screen scraper (“Log Screen”)"
              subtitle="Capture any email, flight booking, checkout page, or banking screen in 1 tap—works in every app (Gmail, Outlook, Safari, Mail) with zero email rules."
              highlighted={highlightedSectionId === 'trigger-screen-capture'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <IosScreenCaptureDiagram channel={channel} desktopOs={desktopOs} />
              {channel === 'folder' ? (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Create a Shortcut named <strong className="font-semibold text-foreground">Log Screen</strong> and add{' '}
                        <strong className="font-semibold text-foreground">Take Screenshot</strong>.
                      </>,
                      <>
                        Add <strong className="font-semibold text-foreground">Extract Text from Image</strong> (Apple&apos;s built-in offline OCR reads every amount, merchant, and date on screen).
                      </>,
                      <>
                        <p>
                          Add <strong className="font-semibold text-foreground">Save File</strong> → Input:{' '}
                          <em>Text from Image</em> → turn{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Ask Where to Save</em> and{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Overwrite If File Exists</em> → pick{' '}
                          <InfoInlineCode>{folderPath}</InfoInlineCode>
                          {folderPathNote}.
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Saves a lightweight <InfoInlineCode className="text-[13px]">.txt</InfoInlineCode> file directly (no JSON escaping issues with quotes or line breaks), and Budget Tracker parses and archives it automatically.
                        </p>
                      </>,
                      <>
                        <strong className="font-semibold text-foreground">Optional 1-tap trigger:</strong> bind{' '}
                        <strong className="font-semibold text-foreground">Log Screen</strong> to{' '}
                        <strong className="font-semibold text-foreground">Back Tap</strong> (<em>Settings → Accessibility → Touch → Back Tap → Double Tap</em>), the{' '}
                        <strong className="font-semibold text-foreground">Action Button</strong>, or{' '}
                        <strong className="font-semibold text-foreground">Control Center</strong>.
                      </>,
                    ]}
                  />
                  <QuietDisclosure
                    open={showScreenJsonAlt}
                    onToggle={() => setShowScreenJsonAlt((v) => !v)}
                    closedLabel="Prefer saving structured JSON instead of .txt?"
                    openLabel="Hide structured JSON option"
                  >
                    <p className="text-[15px] leading-relaxed text-muted-foreground">
                      Insert a <strong className="font-semibold text-foreground">Dictionary</strong> action between{' '}
                      <em>Extract Text from Image</em> and <em>Save File</em> (using a Dictionary automatically escapes quotes and line breaks into valid JSON):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() =>
                          downloadTextFile(
                            'screen-capture.json',
                            iosScreenFolderTemplate,
                            'application/json',
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download JSON Template
                      </Button>
                    </div>
                    <InfoCodeBlock
                      label="Screen Scraper JSON (Dictionary fields)"
                      value={iosScreenFolderTemplate}
                      copied={copiedKey === 'ios-screen-folder'}
                      onCopy={() => copyText('ios-screen-folder', iosScreenFolderTemplate)}
                    />
                  </QuietDisclosure>
                </>
              ) : (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Create a Shortcut named <strong className="font-semibold text-foreground">Log Screen</strong>, add{' '}
                        <strong className="font-semibold text-foreground">Take Screenshot</strong>, then add{' '}
                        <strong className="font-semibold text-foreground">Extract Text from Image</strong>.
                      </>,
                      <>
                        <p>
                          Add <strong className="font-semibold text-foreground">Get Contents of URL</strong>: paste the Request URL below, tap the arrow (<InfoInlineCode>&gt;</InfoInlineCode>) to expand, and configure:
                        </p>
                        <InfoCodeBlock
                          label="Request URL"
                          value={TODOIST_TASKS_ENDPOINT}
                          copied={copiedKey === 'ios-screen-td-url'}
                          onCopy={() => copyText('ios-screen-td-url', TODOIST_TASKS_ENDPOINT)}
                        />
                        <ul className="list-disc list-inside space-y-1.5 text-[15px] pl-1 text-foreground/80">
                          <li>
                            <strong className="font-semibold text-foreground">Method:</strong>{' '}
                            <InfoInlineCode>POST</InfoInlineCode>
                          </li>
                          <li>
                            <strong className="font-semibold text-foreground">Headers:</strong> key{' '}
                            <InfoInlineCode>Authorization</InfoInlineCode> → Bearer value below
                          </li>
                          <li>
                            <strong className="font-semibold text-foreground">Request Body:</strong> choose{' '}
                            <InfoInlineCode>JSON</InfoInlineCode> and add two Text fields:{' '}
                            <InfoInlineCode>project_id</InfoInlineCode> →{' '}
                            <InfoInlineCode>{todoistInboxId.trim() || 'YOUR_SYNC_INBOX_PROJECT_ID'}</InfoInlineCode>, and{' '}
                            <InfoInlineCode>content</InfoInlineCode> → select the blue <em>Text from Image</em> variable.
                          </li>
                        </ul>
                        <p className="text-sm text-muted-foreground">
                          Using <strong>Request Body: JSON</strong> automatically escapes quotes and line breaks in the scraped screen text.
                        </p>
                      </>,
                      <>
                        <strong className="font-semibold text-foreground">Optional 1-tap trigger:</strong> bind{' '}
                        <strong className="font-semibold text-foreground">Log Screen</strong> to{' '}
                        <strong className="font-semibold text-foreground">Back Tap</strong> (<em>Settings → Accessibility → Touch → Back Tap → Double Tap</em>), the{' '}
                        <strong className="font-semibold text-foreground">Action Button</strong>, or{' '}
                        <strong className="font-semibold text-foreground">Control Center</strong>.
                      </>,
                    ]}
                  />
                  <InfoCodeBlock
                    label="Authorization Header Value"
                    value={bearerValue}
                    copied={copiedKey === 'ios-screen-td-hdr'}
                    onCopy={() => copyText('ios-screen-td-hdr', bearerValue)}
                  />
                  <InfoCodeBlock
                    label="JSON Body Structure (reference)"
                    value={iosScreenTodoistTemplate}
                    copied={copiedKey === 'ios-screen-td-body'}
                    onCopy={() => copyText('ios-screen-td-body', iosScreenTodoistTemplate)}
                  />
                </>
              )}
            </TriggerSection>

            {/* 3. iPhone — Siri Voice */}
            <TriggerSection
              id="trigger-siri"
              title="Siri voice (“Log Expense”)"
              subtitle="Dictate cash expenses hands-free by saying “Hey Siri, Log Expense”."
              highlighted={highlightedSectionId === 'trigger-siri'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <IosSiriDiagram channel={channel} desktopOs={desktopOs} />
              {channel === 'folder' ? (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Create a Shortcut named <strong className="font-semibold text-foreground">Log Expense</strong> with{' '}
                        <strong className="font-semibold text-foreground">Ask for Input</strong> (e.g.{' '}
                        <em>“12.50 coffee cash”</em>).
                      </>,
                      <>
                        Add a <strong className="font-semibold text-foreground">Text</strong> action with the JSON template below (replace bracketed placeholders with the blue Shortcut variables).
                      </>,
                      <>
                        <p>
                          Add <strong className="font-semibold text-foreground">Save File</strong> → turn{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Ask Where to Save</em> and{' '}
                          <strong className="font-semibold text-foreground">off</strong> <em>Overwrite If File Exists</em> → pick{' '}
                          <InfoInlineCode>{folderPath}</InfoInlineCode>
                          {folderPathNote}.
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Each capture saves its own new file—zero iCloud sync conflicts, and Budget Tracker moves it to{' '}
                          <InfoInlineCode className="text-[13px]">processed/</InfoInlineCode> automatically.
                        </p>
                      </>,
                    ]}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        downloadTextFile('siri.json', iosSiriFolderTemplate, 'application/json')
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON Template
                    </Button>
                  </div>
                  <InfoCodeBlock
                    label="Siri JSON (paste into Text action)"
                    value={iosSiriFolderTemplate}
                    copied={copiedKey === 'ios-siri-folder'}
                    onCopy={() => copyText('ios-siri-folder', iosSiriFolderTemplate)}
                  />
                </>
              ) : (
                <NumberedSteps
                  steps={[
                    <>
                      Create a Shortcut named <strong className="font-semibold text-foreground">Log Expense</strong> and add an{' '}
                      <strong className="font-semibold text-foreground">Ask for Input</strong> action (prompt:{' '}
                      <em>“What did you spend?”</em>, e.g. <em>“12.50 coffee cash”</em>).
                    </>,
                    <>
                      <p>
                        Add a <strong className="font-semibold text-foreground">Text</strong> action: paste the JSON body below and replace{' '}
                        <InfoInlineCode>[Provided Input]</InfoInlineCode> and{' '}
                        <InfoInlineCode>[Current Date ISO]</InfoInlineCode> with the blue Shortcut variables.
                      </p>
                      <InfoCodeBlock
                        label="JSON Body (paste into Text action)"
                        value={iosSiriTodoistTemplate}
                        copied={copiedKey === 'ios-siri-td-body'}
                        onCopy={() => copyText('ios-siri-td-body', iosSiriTodoistTemplate)}
                      />
                      <div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          onClick={() =>
                            downloadTextFile(
                              'iphone-todoist-siri-template.json',
                              iosSiriTodoistTemplate,
                              'application/json',
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download JSON Template
                        </Button>
                      </div>
                    </>,
                    <>
                      <p>
                        Add <strong className="font-semibold text-foreground">Get Contents of URL</strong>: paste the Request URL below, tap the arrow (<InfoInlineCode>&gt;</InfoInlineCode>) to expand, and configure:
                      </p>
                      <InfoCodeBlock
                        label="Request URL"
                        value={TODOIST_TASKS_ENDPOINT}
                        copied={copiedKey === 'ios-siri-td-url'}
                        onCopy={() => copyText('ios-siri-td-url', TODOIST_TASKS_ENDPOINT)}
                      />
                      <ul className="list-disc list-inside space-y-1.5 text-[15px] pl-1 text-foreground/80">
                        <li>
                          <strong className="font-semibold text-foreground">Method:</strong>{' '}
                          <InfoInlineCode>POST</InfoInlineCode>
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">Headers:</strong> key{' '}
                          <InfoInlineCode>Authorization</InfoInlineCode> → value below; key{' '}
                          <InfoInlineCode>Content-Type</InfoInlineCode> →{' '}
                          <InfoInlineCode>application/json</InfoInlineCode>
                        </li>
                        <li>
                          <strong className="font-semibold text-foreground">Request Body:</strong> choose{' '}
                          <InfoInlineCode>File</InfoInlineCode> and select the{' '}
                          <strong className="font-semibold text-foreground">Text</strong> action from Step 2.
                        </li>
                      </ul>
                      <InfoCodeBlock
                        label="Authorization Header Value (paste into Value box)"
                        value={bearerValue}
                        copied={copiedKey === 'ios-siri-td-hdr'}
                        onCopy={() => copyText('ios-siri-td-hdr', bearerValue)}
                      />
                    </>,
                  ]}
                />
              )}
            </TriggerSection>

            {/* 4. iPhone — Share Sheet */}
            <TriggerSection
              id="trigger-share-sheet"
              title="Share Sheet (screenshots, photos & PDFs)"
              subtitle="Send receipt photos, screenshots, emails, or PDFs to Budget Tracker from any app."
              highlighted={highlightedSectionId === 'trigger-share-sheet'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <IosShareSheetDiagram channel={channel} desktopOs={desktopOs} />
              {channel === 'folder' ? (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Create a Shortcut named{' '}
                        <strong className="font-semibold text-foreground">Send to Budget Tracker</strong> and enable{' '}
                        <strong className="font-semibold text-foreground">Show in Share Sheet</strong> (Images, Text, PDFs).
                      </>,
                      <>
                        Add <strong className="font-semibold text-foreground">Save File</strong> → Input:{' '}
                        <em>Shortcut Input</em> → turn{' '}
                        <strong className="font-semibold text-foreground">off</strong> <em>Ask Where to Save</em> and{' '}
                        <strong className="font-semibold text-foreground">off</strong> <em>Overwrite If File Exists</em> → pick{' '}
                        <InfoInlineCode>{folderPath}</InfoInlineCode>
                        {folderPathNote}.
                      </>,
                    ]}
                  />
                  <QuietDisclosure
                    open={showShareSheetAlt}
                    onToggle={() => setShowShareSheetAlt((v) => !v)}
                    closedLabel="Without a Synced Folder? Use the browser URL fallback"
                    openLabel="Hide browser URL fallback"
                  >
                    <p className="text-[15px] leading-relaxed text-muted-foreground">
                      Alternatively, add <strong className="font-semibold text-foreground">URL Encode</strong> on{' '}
                      <em>Shortcut Input</em> and <strong className="font-semibold text-foreground">Open URLs</strong> with:
                    </p>
                    <InfoCodeBlock
                      label="Browser Share URL"
                      value={shareSheetUrlTemplate}
                      copied={copiedKey === 'ios-share-url'}
                      onCopy={() => copyText('ios-share-url', shareSheetUrlTemplate)}
                    />
                  </QuietDisclosure>
                </>
              ) : (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Create a Shortcut named{' '}
                        <strong className="font-semibold text-foreground">Send to Budget Tracker</strong> and enable{' '}
                        <strong className="font-semibold text-foreground">Show in Share Sheet</strong> (Images, Text, PDFs).
                      </>,
                      <>
                        <p>
                          Add <strong className="font-semibold text-foreground">URL Encode</strong> on{' '}
                          <em>Shortcut Input</em>, then add{' '}
                          <strong className="font-semibold text-foreground">Open URLs</strong> with the URL below:
                        </p>
                        <InfoCodeBlock
                          label="Browser Share URL"
                          value={shareSheetUrlTemplate}
                          copied={copiedKey === 'ios-share-url'}
                          onCopy={() => copyText('ios-share-url', shareSheetUrlTemplate)}
                        />
                      </>,
                    ]}
                  />
                  <QuietDisclosure
                    open={showShareSheetAlt}
                    onToggle={() => setShowShareSheetAlt((v) => !v)}
                    closedLabel="Using a Synced Folder instead?"
                    openLabel="Hide Synced Folder alternative"
                  >
                    <p className="text-[15px] leading-relaxed text-muted-foreground">
                      If you also connect a Synced Folder, replace Step 2 with{' '}
                      <strong className="font-semibold text-foreground">Save File</strong> → Input:{' '}
                      <em>Shortcut Input</em> → turn{' '}
                      <strong className="font-semibold text-foreground">off</strong> <em>Ask Where to Save</em> and{' '}
                      <strong className="font-semibold text-foreground">off</strong> <em>Overwrite If File Exists</em> → pick{' '}
                      <InfoInlineCode>{folderPath}</InfoInlineCode>
                      {folderPathNote} to drop images and PDFs directly into your desktop inbox.
                    </p>
                  </QuietDisclosure>
                </>
              )}
            </TriggerSection>
          </>
        ) : (
          <>
            {/* 1. Android — Google Wallet & bank notifications */}
            <TriggerSection
              id="trigger-android-payments"
              title="Google Wallet & bank notifications (.macro)"
              subtitle="Import a pre-filled MacroDroid file to auto-log card taps and banking alerts."
              highlighted={highlightedSectionId === 'trigger-android-payments'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <AndroidPaymentsDiagram channel={channel} />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => downloadAndroidPayments(channel)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Payments .macro
                </Button>
              </div>

              {channel === 'folder' ? (
                <NumberedSteps
                  steps={[
                    <>
                      Sync a <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode> folder with your computer using{' '}
                      <strong className="font-semibold text-foreground">Syncthing</strong>,{' '}
                      <strong className="font-semibold text-foreground">DriveSync</strong>, or{' '}
                      <strong className="font-semibold text-foreground">OneSync</strong>.
                    </>,
                    <>
                      Install <strong className="font-semibold text-foreground">MacroDroid</strong> (free on Google Play) and import the downloaded{' '}
                      <InfoInlineCode>.macro</InfoInlineCode> file.
                    </>,
                    <>
                      Add your banking apps to the trigger and point <em>Write to File</em> at your synced{' '}
                      <InfoInlineCode>inbox/</InfoInlineCode> folder.
                    </>,
                  ]}
                />
              ) : (
                <>
                  <NumberedSteps
                    steps={[
                      <>
                        Open <strong className="font-semibold text-foreground">MacroDroid → Export / Import → Import</strong> and select the downloaded{' '}
                        <InfoInlineCode>.macro</InfoInlineCode> file (pre-filled with your Todoist credentials).
                      </>,
                      <>
                        Open the <em>Notification Received</em> trigger to add your banking apps (Google Wallet &amp; Revolut are pre-selected).
                      </>,
                    ]}
                  />

                  <QuietDisclosure
                    open={showManualAndroidHttp}
                    onToggle={() => setShowManualAndroidHttp((v) => !v)}
                    closedLabel="Building the MacroDroid HTTP Request manually?"
                    openLabel="Hide manual HTTP fields"
                  >
                    <InfoCodeBlock
                      label="Request URL (POST)"
                      value={TODOIST_TASKS_ENDPOINT}
                      copied={copiedKey === 'and-pay-url'}
                      onCopy={() => copyText('and-pay-url', TODOIST_TASKS_ENDPOINT)}
                    />
                    <InfoCodeBlock
                      label="HTTP Header"
                      value={authHeader}
                      copied={copiedKey === 'and-pay-hdr'}
                      onCopy={() => copyText('and-pay-hdr', authHeader)}
                    />
                    <InfoCodeBlock
                      label="JSON Body (MacroDroid)"
                      value={androidPaymentsManualTemplate}
                      copied={copiedKey === 'and-pay-body'}
                      onCopy={() => copyText('and-pay-body', androidPaymentsManualTemplate)}
                    />
                  </QuietDisclosure>
                </>
              )}
            </TriggerSection>

            {/* 2. Android — Email receipts */}
            <TriggerSection
              id="trigger-email"
              title="Email receipts (.macro / IMAP)"
              subtitle="Auto-capture receipt emails via MacroDroid. Duplicates with payment notifications are skipped."
              highlighted={highlightedSectionId === 'trigger-email'}
              onJumpToChecklist={onJumpToChecklist}
            >
              <AndroidEmailDiagram
                channel={channel}
                todoistMode={androidTodoistEmailMode}
              />
              {channel === 'folder' ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="gap-1.5"
                      onClick={() => downloadAndroidEmails('folder')}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Synced Folder Email .macro
                    </Button>
                  </div>
                  <NumberedSteps
                    steps={[
                      <>
                        Install <strong className="font-semibold text-foreground">MacroDroid</strong> (free on Google Play) and import the downloaded{' '}
                        <InfoInlineCode>.macro</InfoInlineCode> file.
                      </>,
                      <>
                        Gmail, Outlook, and Spark are pre-selected with receipt keyword filtering.
                      </>,
                      <>
                        Point the <em>Write to File</em> action at your synced{' '}
                        <InfoInlineCode>BudgetTracker/inbox/</InfoInlineCode> folder.
                      </>,
                    ]}
                  />
                </>
              ) : (
                <div className="space-y-5">
                  <UnderlineTabs<'notif' | 'imap'>
                    ariaLabel="Android Todoist email capture mode"
                    value={androidTodoistEmailMode}
                    onChange={setAndroidTodoistEmailMode}
                    options={[
                      { id: 'notif', label: 'Notification Filter (.macro)' },
                      { id: 'imap', label: 'IMAP (Full Body)' },
                    ]}
                  />

                  {androidTodoistEmailMode === 'notif' ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="gap-1.5"
                          onClick={() => downloadAndroidEmails('todoist')}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download Todoist Email .macro
                        </Button>
                      </div>
                      <NumberedSteps
                        steps={[
                          <>
                            Import the downloaded <InfoInlineCode>.macro</InfoInlineCode> file into{' '}
                            <strong className="font-semibold text-foreground">MacroDroid</strong> — your Todoist token and project ID are already pre-filled.
                          </>,
                          <>
                            Intercepts Gmail, Outlook, or Spark notifications matching receipt keywords (no IMAP password needed).
                          </>,
                        ]}
                      />
                      <InfoCodeBlock
                        label="JSON Body (reference)"
                        value={androidEmailNotifTemplate}
                        copied={copiedKey === 'and-em-notif'}
                        onCopy={() => copyText('and-em-notif', androidEmailNotifTemplate)}
                      />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <NumberedSteps
                        steps={[
                          <>
                            In <strong className="font-semibold text-foreground">MacroDroid</strong>, pick Trigger{' '}
                            <em>Connectivity → Email Received (IMAP)</em> and enter your email + App Password.
                          </>,
                          <>
                            Filter Subject Contains <InfoInlineCode>receipt</InfoInlineCode> (or leave blank to let Budget Tracker filter it).
                          </>,
                          <>
                            Action: <InfoInlineCode>POST</InfoInlineCode> to{' '}
                            <InfoInlineCode>{TODOIST_TASKS_ENDPOINT}</InfoInlineCode> with your Authorization header and JSON below:
                          </>,
                        ]}
                      />
                      <InfoCodeBlock
                        label="HTTP Header"
                        value={authHeader}
                        copied={copiedKey === 'and-em-imap-hdr'}
                        onCopy={() => copyText('and-em-imap-hdr', authHeader)}
                      />
                      <InfoCodeBlock
                        label="JSON Body (MacroDroid IMAP)"
                        value={androidEmailImapTemplate}
                        copied={copiedKey === 'and-em-imap-body'}
                        onCopy={() => copyText('and-em-imap-body', androidEmailImapTemplate)}
                      />
                    </div>
                  )}
                </div>
              )}
            </TriggerSection>
          </>
        )}
      </div>
    </div>
  );
}
