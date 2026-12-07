import { Database } from 'lucide-react';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import {
  InfoBlock,
  InfoHeroBanner,
  InfoInlineCode,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import { SpaciousVaultBlock } from '../InfoActionWidgets';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';
import type { InfoPageId } from '../infoTypes';

interface PrivacyBackupsPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  persisted: boolean | null;
  sync?: SyncCoordinatorState;
}

export function PrivacyBackupsPage({
  onNavigate,
  onOpenSettings,
  persisted,
  sync,
}: PrivacyBackupsPageProps) {
  const statusTone =
    sync?.vaultStatus === 'connected' || persisted ? 'emerald' : 'amber';
  const statusLabel =
    sync?.vaultStatus === 'connected'
      ? `Auto-saving to ${sync.vaultFolderName ?? 'Vault'}/`
      : persisted === true
        ? 'Persistent browser storage'
        : 'Local browser storage';

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="privacy-backups"
        title="Privacy & Backups"
        lead="No accounts, no subscriptions, and no developer servers. Your entire budget stays privately on your device."
        status={<InfoLiveStatus tone={statusTone}>{statusLabel}</InfoLiveStatus>}
      />

      {/* 1. Auto-Save Folder */}
      <InfoBlock
        id="disk-vault"
        title="Auto-save to a synced folder"
        subtitle="The easiest way to protect against browser cache clears and open your budget on another computer."
      >
        {sync && <SpaciousVaultBlock sync={sync} />}
      </InfoBlock>

      {/* 2. Three Plain-English Guarantees */}
      <InfoBlock title="How your data stays safe">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-6 pt-1">
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-semibold text-teal-700 dark:text-teal-300">
              100% on your device
            </h3>
            <p className="text-base leading-[1.68] text-muted-foreground">
              Your database lives in local SQLite inside this browser—never uploaded to any backend.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-semibold text-teal-700 dark:text-teal-300">
              Multi-tab safe
            </h3>
            <p className="text-base leading-[1.68] text-muted-foreground">
              Opening the app in two tabs stays synced automatically instead of overwriting changes.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-semibold text-teal-700 dark:text-teal-300">
              Private phone sync
            </h3>
            <p className="text-base leading-[1.68] text-muted-foreground">
              A paired phone only sees your account names—never your balances or spending history.
            </p>
          </div>
        </div>
      </InfoBlock>

      {/* 3. Portable Exports */}
      <InfoBlock
        id="exports"
        title="Download a backup anytime"
        subtitle="Export before clearing browser site data or switching computers—zero lock-in."
      >
        <div className="rounded-2xl bg-teal-500/[0.08] dark:bg-teal-400/[0.09] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-base">
            <span>
              <InfoInlineCode>.json</InfoInlineCode>{' '}
              <span className="text-muted-foreground">Full restore</span>
            </span>
            <span>
              <InfoInlineCode>.sqlite</InfoInlineCode>{' '}
              <span className="text-muted-foreground">Raw database</span>
            </span>
            <span>
              <InfoInlineCode>.csv</InfoInlineCode>{' '}
              <span className="text-muted-foreground">Spreadsheets</span>
            </span>
          </div>

          <Button onClick={() => onOpenSettings('data')} className="gap-2 shrink-0">
            <Database className="h-4 w-4" />
            Backup Settings
          </Button>
        </div>
      </InfoBlock>

      <InfoNextCard currentId="privacy-backups" onNavigate={onNavigate} />
    </article>
  );
}
