import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  Loader2,
  Settings,
  Sparkles,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DesktopOs, PhoneOs } from '@/lib/phoneSetupChecklist';
import {
  IOS_SHORTCUT_LINKS,
  downloadStarterKit,
  getStarterKitFilename,
  getStarterKitManifest,
  hasStarterKitDownload,
  type StarterKitItem,
  type StarterKitOptions,
} from '@/lib/starterKit';
import { Button } from '@/components/ui/button';
import { InfoInlineCode } from '../InfoPrimitives';
import type { SyncDeliveryChannel } from './PhoneSyncTriggerGuides';

export interface StarterKitCardProps {
  phoneOs: PhoneOs;
  desktopOs: DesktopOs;
  channel: SyncDeliveryChannel;
  todoistToken: string;
  todoistInboxId: string;
  onOpenSyncSettings: () => void;
}

function ManifestItemIcon({ kind }: { kind: StarterKitItem['kind'] }) {
  switch (kind) {
    case 'folder':
      return <Folder className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />;
    case 'macro':
      return <Zap className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />;
    case 'shortcut':
      return <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" />;
    case 'template':
      return <FileCode2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />;
    case 'readme':
    default:
      return <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
  }
}

export function StarterKitCard({
  phoneOs,
  desktopOs,
  channel,
  todoistToken,
  todoistInboxId,
  onOpenSyncSettings,
}: StarterKitCardProps) {
  const [downloading, setDownloading] = useState(false);

  const appUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';

  const options: StarterKitOptions = {
    phoneOs,
    desktopOs,
    channel,
    todoistToken,
    todoistInboxId,
    appUrl,
  };

  const filename = getStarterKitFilename(options);
  const manifest = getStarterKitManifest(options);
  const canDownload = hasStarterKitDownload(options);
  const todoistConfigured = Boolean(todoistToken.trim() && todoistInboxId.trim());

  const activeIosLinks =
    phoneOs === 'ios'
      ? IOS_SHORTCUT_LINKS.filter(
          (entry) => entry.channel === channel && entry.icloudUrl.trim().length > 0,
        )
      : [];

  const phoneLabel = phoneOs === 'ios' ? 'iPhone' : 'Android';
  const desktopLabel = desktopOs === 'mac' ? 'Mac' : 'Windows';
  const channelLabel = channel === 'folder' ? 'Synced Folder' : 'Todoist';
  const icloudDriveLabel =
    desktopOs === 'mac' ? 'iCloud Drive' : 'iCloud Drive (via iCloud for Windows)';

  const handleDownload = async () => {
    if (downloading || !canDownload) return;
    setDownloading(true);
    try {
      const result = await downloadStarterKit(options);
      const shortcutNote =
        result.includedSignedShortcuts > 0
          ? ` (including ${result.includedSignedShortcuts} signed ${
              result.includedSignedShortcuts === 1 ? 'shortcut' : 'shortcuts'
            })`
          : '';
      toast.success(`Downloaded ${result.filename}`, {
        description: `${result.fileCount} ${result.fileCount === 1 ? 'item' : 'items'} bundled${shortcutNote}.`,
      });
    } catch (err) {
      console.error('Failed to download starter kit:', err);
      toast.error('Could not build the Starter Kit archive. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section
      id="starter-kit"
      aria-label="Ready-made starter kit"
      className="scroll-mt-24 rounded-2xl border border-sky-500/25 bg-sky-500/[0.06] dark:bg-sky-400/[0.07] p-5 sm:p-6 space-y-4"
    >
      {/* Header + Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-sky-800 dark:text-sky-200">
              Fast path
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {phoneLabel} · {desktopLabel} · {channelLabel}
            </span>
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Ready-Made Starter Kit
          </h2>
          <p className="text-[14.5px] leading-relaxed text-muted-foreground max-w-2xl">
            {channel === 'folder' && phoneOs === 'ios' ? (
              <>
                Downloads one clean{' '}
                <InfoInlineCode className="text-[13px]">BudgetTracker/inbox/</InfoInlineCode>{' '}
                folder—unzip into {icloudDriveLabel} and click{' '}
                <strong className="font-semibold text-foreground">Connect Folder</strong>. iPhone
                Shortcuts save a brand-new file into{' '}
                <InfoInlineCode className="text-[13px]">inbox/</InfoInlineCode> on every tap (no
                editing or appending to a single file).
              </>
            ) : channel === 'folder' && phoneOs === 'android' ? (
              <>
                Unzip, move{' '}
                <InfoInlineCode className="text-[13px]">BudgetTracker/</InfoInlineCode> to your
                synced drive, and import the 2{' '}
                <InfoInlineCode className="text-[13px]">.macro</InfoInlineCode> files in
                MacroDroid.
              </>
            ) : phoneOs === 'android' ? (
              <>
                Download just the 2 ready-to-import, pre-filled{' '}
                <InfoInlineCode className="text-[13px]">.macro</InfoInlineCode> files for
                MacroDroid—no folders or extra text files.
              </>
            ) : activeIosLinks.length > 0 ? (
              <>
                Add the ready-made Todoist Shortcuts to your iPhone in one tap below.
              </>
            ) : (
              <>
                No download needed—jump straight to the 3-step copy-paste Shortcut guides right
                below.
              </>
            )}
          </p>
        </div>

        {canDownload && (
          <div className="shrink-0 flex flex-col sm:items-end gap-1.5">
            <Button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="gap-2 w-full sm:w-auto"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>{downloading ? 'Building .zip…' : 'Download Starter Kit (.zip)'}</span>
            </Button>
            <span
              className="font-mono text-[11px] text-muted-foreground truncate max-w-[260px]"
              title={filename}
            >
              {filename}
            </span>
          </div>
        )}
      </div>

      {/* Quiet inline Todoist credentials note */}
      {channel === 'todoist' && !todoistConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-sm">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <p className="leading-snug text-foreground/85">
              Add your Todoist API Token &amp; Project ID in{' '}
              <strong className="font-semibold text-foreground">Sync Settings</strong> so your{' '}
              {phoneOs === 'android' ? '.macro files download' : 'copy-paste templates below are'}{' '}
              pre-filled.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenSyncSettings}
            className="gap-1.5 shrink-0 h-8"
          >
            <Settings className="h-3.5 w-3.5" />
            Sync Settings
          </Button>
        </div>
      )}

      {/* Scannable manifest preview (only when the kit has downloadable items) */}
      {manifest.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              What&apos;s inside
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {manifest.length} {manifest.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <ul className="rounded-xl border border-border/60 bg-background/80 divide-y divide-border/50 overflow-hidden">
            {manifest.map((item) => (
              <li
                key={item.path}
                className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ManifestItemIcon kind={item.kind} />
                  <code className="font-mono text-[12.5px] text-foreground break-all">
                    {item.path}
                  </code>
                </div>
                <span className="text-xs text-muted-foreground sm:text-right pl-5.5 sm:pl-0 shrink-0">
                  {item.description}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* iPhone Shortcuts iCloud links, Todoist callout, or subtle signing note */}
      {phoneOs === 'ios' &&
        (activeIosLinks.length > 0 ? (
          <div className="pt-1 space-y-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground block">
              One-tap Apple Shortcuts
            </span>
            <div className="flex flex-wrap gap-2">
              {activeIosLinks.map((entry) => (
                <a
                  key={entry.id}
                  href={entry.icloudUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-background/90 hover:bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-800 dark:text-sky-200 transition-colors"
                >
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>Add {entry.label}</span>
                  <ExternalLink className="h-3 w-3 opacity-65 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        ) : channel === 'todoist' && !canDownload ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-background/80 px-3.5 py-2.5 text-sm text-foreground/85">
              <ArrowDown className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>
                Follow the 3-step copy-paste guides right below to add Apple Pay, Email, or Siri
                Shortcuts to your iPhone.
              </span>
            </div>
            <p className="text-[11.5px] text-muted-foreground">
              Signed <code className="font-mono text-foreground/75">.shortcut</code> files or
              one-tap iCloud links can be added anytime in{' '}
              <code className="font-mono text-foreground/75">public/integrations/ios/</code>.
            </p>
          </div>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            Any signed <code className="font-mono text-foreground/75">.shortcut</code> files added
            to <code className="font-mono text-foreground/75">public/integrations/ios/</code> are
            bundled automatically alongside{' '}
            <code className="font-mono text-foreground/75">BudgetTracker/</code>.
          </p>
        ))}
    </section>
  );
}
