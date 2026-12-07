import { HelpCircle, Smartphone, Wrench } from 'lucide-react';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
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
import type { SetupRecipeId } from '../SetupRecipeDialog';
import type { InfoPageId } from '../infoTypes';

interface PhoneSyncPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenRecipe: (recipe: SetupRecipeId) => void;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
}

export function PhoneSyncPage({
  onNavigate,
  onOpenRecipe,
  phoneSyncState,
  connectedPhones,
  onPairingRegenerated,
  sync,
}: PhoneSyncPageProps) {
  const statusTone =
    sync?.vaultStatus === 'connected' || connectedPhones > 0 ? 'emerald' : 'neutral';
  const statusLabel =
    sync?.vaultStatus === 'connected'
      ? `Synced folder connected (${sync.vaultFolderName ?? 'Vault'})`
      : connectedPhones > 0
        ? `${connectedPhones} ${connectedPhones === 1 ? 'phone' : 'phones'} live`
        : phoneSyncState === 'listening'
          ? 'QR ready to scan'
          : 'Ready to set up';

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="phone-sync"
        title="Phone Sync"
        lead="Log expenses on the go—scan a QR code for quick cash & receipt photos, or connect a synced folder for hands-free card taps."
        status={<InfoLiveStatus tone={statusTone}>{statusLabel}</InfoLiveStatus>}
      />

      {/* Option 1: QR Quick Capture */}
      <InfoBlock
        id="quick-capture"
        title="Quick Capture (Scan Once)"
        subtitle="Best for cash, paper receipts, and screenshots on any phone. Works offline and needs zero accounts."
      >
        <SpaciousQrCaptureBlock
          connectionState={phoneSyncState}
          connectedPhones={connectedPhones}
          onPairingRegenerated={onPairingRegenerated}
        />

        <button
          type="button"
          onClick={() => onOpenRecipe('qr-faq')}
          className="inline-flex items-center gap-2 text-[15px] font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4 cursor-pointer"
        >
          <HelpCircle className="h-4 w-4" />
          How does QR pairing work without an account?
        </button>
      </InfoBlock>

      {/* Option 2: Hands-Free Auto-Sync */}
      <InfoBlock
        id="hands-free-sync"
        title="Hands-Free Auto-Sync"
        subtitle="Want Apple Pay, Google Wallet, or Siri to log purchases automatically—even while your laptop is asleep?"
      >
        {sync && (
          <SpaciousVaultBlock
            sync={sync}
            tintClass="bg-sky-500/[0.07] dark:bg-sky-400/[0.08]"
          />
        )}

        <div className="space-y-3 pt-1">
          <p className="text-base text-muted-foreground leading-[1.68]">
            Once your folder is connected, follow the 2-minute setup for your phone:
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={() => onOpenRecipe('iphone-auto')}
              className="gap-2"
            >
              <Smartphone className="h-4 w-4" />
              Set up iPhone (Apple Pay &amp; Siri)
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenRecipe('android-auto')}
              className="gap-2"
            >
              <Smartphone className="h-4 w-4" />
              Set up Android (Wallet &amp; Banks)
            </Button>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => onOpenRecipe('todoist-fallback')}
            className="inline-flex items-center gap-2 text-[15px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Wrench className="h-4 w-4" />
            Using Safari/Firefox or prefer Todoist? Open Todoist Bridge setup →
          </button>
        </div>
      </InfoBlock>

      <InfoNextCard currentId="phone-sync" onNavigate={onNavigate} />
    </article>
  );
}
