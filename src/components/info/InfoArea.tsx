import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { ArrowLeft, BookOpen, PlayCircle, Settings } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { isStoragePersisted } from '@/lib/database';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { StatusTone } from './InfoPrimitives';
import {
  INFO_TOPICS,
  TOPIC_THEMES,
  type InfoAreaProps,
  type InfoPageId,
  type InfoTopicId,
} from './infoTypes';
import { InfoHub } from './InfoHub';
import { SetupRecipeDialog, type SetupRecipeRequest } from './SetupRecipeDialog';
import { GettingStartedPage } from './pages/GettingStartedPage';
import { PhoneSyncPage } from './pages/PhoneSyncPage';
import { ReceiptsEmailPage } from './pages/ReceiptsEmailPage';
import { CategorizationAiPage } from './pages/CategorizationAiPage';
import { PrivacyBackupsPage } from './pages/PrivacyBackupsPage';
import { SelfHostingPage } from './pages/SelfHostingPage';

const LegacyHelpGuide = lazy(() =>
  import('@/components/HelpGuide').then((m) => ({ default: m.HelpGuide })),
);

export function InfoArea(props: InfoAreaProps) {
  const {
    initialPage = 'hub',
    onOpenSettings,
    onLaunchOnboarding,
    onResumeOnboarding,
    onBack,
    phoneSyncState = 'idle',
    connectedPhones = 0,
    onPairingRegenerated,
    sync,
  } = props;

  const { baseCurrency, accounts } = useData();
  const [mode, setMode] = useState<'simplified' | 'legacy'>('simplified');
  const [prevInitialPage, setPrevInitialPage] = useState<InfoPageId>(initialPage);
  const [activePage, setActivePage] = useState<InfoPageId>(initialPage);
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  const [activeRecipe, setActiveRecipe] = useState<SetupRecipeRequest | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  if (initialPage !== prevInitialPage) {
    setPrevInitialPage(initialPage);
    setActivePage(initialPage);
    if (initialPage !== 'hub') {
      setMode('simplified');
    }
  }

  useEffect(() => {
    void isStoragePersisted().then(setPersisted);
  }, []);

  const navigate = useCallback((page: InfoPageId, anchorId?: string) => {
    setActivePage(page);
    setPendingAnchor(anchorId ?? null);
    if (!anchorId && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    if (!pendingAnchor || mode !== 'simplified') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(pendingAnchor);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setPendingAnchor(null);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activePage, pendingAnchor, mode]);

  const todoistToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistToken') || '' : '';
  const todoistInboxId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_todoistInboxId') || '' : '';
  const aiToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_aiToken') || '' : '';
  const todoistConnected = Boolean(todoistToken && todoistInboxId);
  const byoAiActive = Boolean(aiToken.trim());

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');

  const vaultStatus = sync?.vaultStatus;
  const vaultFolderName = sync?.vaultFolderName;

  const statuses = useMemo<Record<InfoTopicId, { tone: StatusTone; label: string }>>(() => {
    const phoneStatus: { tone: StatusTone; label: string } =
      vaultStatus === 'connected'
        ? { tone: 'emerald', label: `Folder connected (${vaultFolderName ?? 'Vault'})` }
        : connectedPhones > 0
          ? { tone: 'emerald', label: `${connectedPhones} ${connectedPhones === 1 ? 'phone' : 'phones'} live` }
          : todoistConnected
            ? { tone: 'emerald', label: 'Todoist active' }
            : phoneSyncState === 'listening'
              ? { tone: 'neutral', label: 'QR ready to scan' }
              : { tone: 'neutral', label: 'Ready to set up' };

    const privacyStatus: { tone: StatusTone; label: string } =
      vaultStatus === 'connected'
        ? { tone: 'emerald', label: 'Auto-saving to disk' }
        : vaultStatus === 'needs_permission'
          ? { tone: 'amber', label: 'Reconnect folder' }
          : persisted === true
            ? { tone: 'emerald', label: 'Saved in browser' }
            : { tone: 'neutral', label: 'Local browser storage' };

    return {
      'getting-started': {
        tone: 'emerald',
        label: `${baseCurrency} · ${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}`,
      },
      'phone-sync': phoneStatus,
      'receipts-email': {
        tone: 'emerald',
        label: '100% local & free',
      },
      'categorization-ai': {
        tone: byoAiActive ? 'indigo' : 'emerald',
        label: byoAiActive ? 'Gemini AI active' : '100% local rules',
      },
      'privacy-backups': privacyStatus,
      'self-hosting': {
        tone: !isLocalhost ? 'emerald' : 'neutral',
        label: !isLocalhost ? 'Hosted on HTTPS' : 'Running locally',
      },
    };
  }, [
    baseCurrency,
    accounts.length,
    vaultStatus,
    vaultFolderName,
    connectedPhones,
    todoistConnected,
    phoneSyncState,
    byoAiActive,
    persisted,
    isLocalhost,
  ]);

  if (mode === 'legacy') {
    return (
      <Suspense
        fallback={
          <div className="py-12 text-center text-sm text-muted-foreground">
            Loading legacy single-page reference…
          </div>
        }
      >
        <LegacyHelpGuide
          {...props}
          onSwitchToSimplified={() => {
            setMode('simplified');
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
        />
      </Suspense>
    );
  }

  if (activePage === 'hub') {
    return (
      <InfoHub
        statuses={statuses}
        onSelectTopic={(topicId, anchorId) => navigate(topicId, anchorId)}
        onOpenSettings={onOpenSettings}
        onLaunchOnboarding={onLaunchOnboarding}
        onResumeOnboarding={onResumeOnboarding}
        onBack={onBack}
        onSwitchToLegacy={() => {
          setMode('legacy');
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />
    );
  }

  return (
    <div className="max-w-3xl mx-auto pb-20 space-y-8">
      {/* Paused onboarding banner */}
      {onResumeOnboarding && (
        <div className="rounded-2xl bg-emerald-500/[0.1] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[15px] font-medium text-foreground">
            <PlayCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <span>First-time setup is paused</span>
          </div>
          <Button onClick={onResumeOnboarding} size="sm" className="shrink-0">
            Resume Wizard
          </Button>
        </div>
      )}

      {/* Clean Single-Row Top Topic Bar (No Sidebar!) */}
      <nav aria-label="Help topics" className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => navigate('hub')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All topics</span>
        </button>

        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-full">
          {INFO_TOPICS.map((topic) => {
            const active = activePage === topic.id;
            const theme = TOPIC_THEMES[topic.id];
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => navigate(topic.id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap cursor-pointer',
                  active
                    ? theme.pillActive
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/70',
                )}
              >
                {topic.shortTitle}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Topic Page */}
      <div>
        {activePage === 'getting-started' && (
          <GettingStartedPage
            onNavigate={navigate}
            onOpenSettings={onOpenSettings}
            onLaunchOnboarding={onLaunchOnboarding}
            onResumeOnboarding={onResumeOnboarding}
          />
        )}
        {activePage === 'phone-sync' && (
          <PhoneSyncPage
            onNavigate={navigate}
            onOpenRecipe={setActiveRecipe}
            onOpenSettings={onOpenSettings}
            phoneSyncState={phoneSyncState}
            connectedPhones={connectedPhones}
            onPairingRegenerated={onPairingRegenerated}
            sync={sync}
          />
        )}
        {activePage === 'receipts-email' && (
          <ReceiptsEmailPage
            onNavigate={navigate}
            onOpenRecipe={(id) => setActiveRecipe({ id })}
          />
        )}
        {activePage === 'categorization-ai' && (
          <CategorizationAiPage
            onNavigate={navigate}
            onOpenSettings={onOpenSettings}
          />
        )}
        {activePage === 'privacy-backups' && (
          <PrivacyBackupsPage
            onNavigate={navigate}
            onOpenSettings={onOpenSettings}
            persisted={persisted}
            sync={sync}
          />
        )}
        {activePage === 'self-hosting' && (
          <SelfHostingPage
            onNavigate={navigate}
            onOpenSettings={onOpenSettings}
            connectedPhones={connectedPhones}
            sync={sync}
          />
        )}
      </div>

      {/* Quiet Footer Utilities */}
      <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="hover:text-foreground transition-colors cursor-pointer"
          >
            ← Back to App
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings('general')}
            className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setMode('legacy');
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5" />
          Legacy single-page view
        </button>
      </div>

      {/* On-Demand Technical Setup Dialog */}
      <SetupRecipeDialog
        request={activeRecipe}
        onOpenChange={(open) => {
          if (!open) setActiveRecipe(null);
        }}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
}
