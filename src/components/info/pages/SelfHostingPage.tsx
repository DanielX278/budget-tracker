import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Database,
  FolderOpen,
  Rocket,
} from 'lucide-react';
import { toast } from 'sonner';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import {
  InfoBlock,
  InfoCodeBlock,
  InfoHeroBanner,
  InfoInlineCode,
  InfoLiveStatus,
} from '../InfoPrimitives';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';
import type { InfoPageId } from '../infoTypes';

interface SelfHostingPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  connectedPhones: number;
  sync?: SyncCoordinatorState;
}

export function SelfHostingPage({
  onNavigate,
  onOpenSettings,
  connectedPhones,
  sync,
}: SelfHostingPageProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const todoistToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistToken') || '' : '';
  const todoistInboxId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistInboxId') || '' : '';
  const todoistConnected = Boolean(todoistToken && todoistInboxId);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
  const shareUrl = isLocalhost ? 'https://<your-username>.github.io/budget-tracker/' : currentAppUrl;

  const friendInviteMessage = [
    `Hey! Try out my Budget Tracker app here: ${shareUrl}`,
    ``,
    `• $0 forever, zero signup, zero server — all your data stays privately on your device.`,
    `• On first open, pick your currency and add your accounts (or try sample data).`,
    `• Open ℹ️ Help & Setup to connect a synced folder for backups or pair your phone via QR / Apple Pay / Google Wallet.`,
  ].join('\n');

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success('Copied to clipboard');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="self-hosting"
        title="Self-Hosting & Sharing"
        lead="Publish your own free HTTPS link once on GitHub Pages or Cloudflare Pages and share cleanly with friends."
        status={
          <InfoLiveStatus tone={!isLocalhost ? 'emerald' : 'neutral'}>
            {!isLocalhost ? 'Hosted on HTTPS' : 'Running on localhost'}
          </InfoLiveStatus>
        }
      />

      {/* Share with a Friend */}
      <InfoBlock
        id="share-friend"
        title="Share with a friend"
        subtitle="Send only your hosted HTTPS link—never your own backup file. Every person gets a fresh private database."
      >
        <InfoCodeBlock
          label={isLocalhost ? 'Invite message (swap in your HTTPS link once hosted)' : 'Ready-to-send invite'}
          value={friendInviteMessage}
          copied={copiedKey === 'invite'}
          onCopy={() => copyText('invite', friendInviteMessage)}
        />
      </InfoBlock>

      {/* Go-Live Checklist */}
      <InfoBlock
        id="go-live"
        title="Go-live checklist"
        subtitle="Four quick steps to move from localhost to a permanent $0 HTTPS app."
      >
        <div className="divide-y divide-border/70 border-y border-border/70">
          {/* 1 */}
          <div className="py-5 flex items-start gap-3.5">
            {!isLocalhost ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-1" />
            ) : (
              <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-1" />
            )}
            <div className="space-y-1">
              <h3 className="text-[17px] font-semibold text-foreground">
                1. Publish on GitHub Pages (HTTPS)
              </h3>
              <p className="text-base leading-[1.68] text-muted-foreground">
                Push to GitHub and enable <strong className="font-medium text-foreground">Settings → Pages → GitHub Actions</strong>. The included workflow deploys automatically with zero bundled API keys.
              </p>
            </div>
          </div>

          {/* 2 */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              {sync?.vaultStatus === 'connected' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-1" />
              ) : (
                <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-1" />
              )}
              <div className="space-y-1">
                <h3 className="text-[17px] font-semibold text-foreground">
                  2. Connect your synced Vault folder
                </h3>
                <p className="text-base leading-[1.68] text-muted-foreground">
                  Open your HTTPS link in Chrome or Edge and bind a synced folder.
                  {isLocalhost && (
                    <> Export a <InfoInlineCode>.json</InfoInlineCode> backup first to bring over your localhost data.</>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0 sm:pt-0.5">
              {sync && sync.vaultSupported && sync.vaultStatus !== 'connected' && (
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5"
                  onClick={() =>
                    void (sync.vaultStatus === 'needs_permission'
                      ? sync.reconnectVault()
                      : sync.connectVault())
                  }
                >
                  <FolderOpen className="h-4 w-4" />
                  Connect Folder
                </Button>
              )}
              {isLocalhost && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => onOpenSettings('data')}
                >
                  <Database className="h-4 w-4" />
                  Export
                </Button>
              )}
            </div>
          </div>

          {/* 3 */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              {connectedPhones > 0 || todoistConnected ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-1" />
              ) : (
                <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-1" />
              )}
              <div className="space-y-1">
                <h3 className="text-[17px] font-semibold text-foreground">
                  3. Pair your phone &amp; automations
                </h3>
                <p className="text-base leading-[1.68] text-muted-foreground">
                  Scan the QR code or configure Apple Pay, Siri, or Android MacroDroid under Phone Sync.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5 shrink-0 sm:pt-0.5"
              onClick={() => onNavigate('phone-sync')}
            >
              <Rocket className="h-4 w-4" />
              Phone Sync
            </Button>
          </div>

          {/* 4 */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <Circle className="h-5 w-5 text-muted-foreground shrink-0 mt-1" />
              <div className="space-y-1">
                <h3 className="text-[17px] font-semibold text-foreground">
                  4. Test &amp; share with friends
                </h3>
                <p className="text-base leading-[1.68] text-muted-foreground">
                  Try logging one test expense from your phone, confirm it lands in Needs Review, and send your invite link.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5 shrink-0"
              onClick={() => copyText('check-invite', friendInviteMessage)}
            >
              {copiedKey === 'check-invite' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedKey === 'check-invite' ? 'Copied' : 'Copy Invite'}
            </Button>
          </div>
        </div>
      </InfoBlock>
    </article>
  );
}
