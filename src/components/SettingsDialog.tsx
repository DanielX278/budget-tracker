import { useState, useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import {
  DEFAULT_AI_MODEL,
  getEffectiveAiModel,
  getKeywordMap,
  setKeywordMap,
} from '@/lib/categorizer';
import { isStoragePersisted } from '@/lib/database';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import type { InfoTopicId } from '@/components/info/infoTypes';
import { MatchSimulatorDialog } from '@/components/MatchSimulatorDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  SETTINGS_TABS,
  normalizeSettingsTab,
  type PersistedSettingsForm,
  type SettingsTabId,
  type SettingsTabInput,
} from '@/components/settings/settingsTypes';
import { GeneralSettingsTab } from '@/components/settings/GeneralSettingsTab';
import { SyncSettingsTab } from '@/components/settings/SyncSettingsTab';
import { AiTestingSettingsTab } from '@/components/settings/AiTestingSettingsTab';
import { KeywordsSettingsTab } from '@/components/settings/KeywordsSettingsTab';
import { DataBackupsSettingsTab } from '@/components/settings/DataBackupsSettingsTab';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: SettingsTabInput;
  phoneSyncState?: SyncConnectionState;
  connectedPhones?: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
  onOpenGuide?: (topicId?: InfoTopicId) => void;
}

const FORM_STORAGE_KEYS: Record<keyof PersistedSettingsForm, string> = {
  todoistToken: 'budgetTracker_todoistToken',
  todoistProjectId: 'budgetTracker_todoistProjectId',
  todoistInboxId: 'budgetTracker_todoistInboxId',
  aiToken: 'budgetTracker_aiToken',
  aiModel: 'budgetTracker_aiModel',
};

function readInitialForm(): PersistedSettingsForm {
  if (typeof localStorage === 'undefined') {
    return {
      todoistToken: '',
      todoistProjectId: '',
      todoistInboxId: '',
      aiToken: '',
      aiModel: DEFAULT_AI_MODEL,
    };
  }
  return {
    todoistToken: localStorage.getItem('budgetTracker_todoistToken') || '',
    todoistProjectId: localStorage.getItem('budgetTracker_todoistProjectId') || '',
    todoistInboxId: localStorage.getItem('budgetTracker_todoistInboxId') || '',
    aiToken: localStorage.getItem('budgetTracker_aiToken') || '',
    aiModel: getEffectiveAiModel(),
  };
}

export function SettingsDialog({
  open,
  onOpenChange,
  defaultTab = 'general',
  phoneSyncState = 'idle',
  connectedPhones = 0,
  onPairingRegenerated,
  sync,
  onOpenGuide,
}: SettingsDialogProps) {
  const { openOnboarding } = useData();
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevDefaultTab, setPrevDefaultTab] = useState(defaultTab);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => normalizeSettingsTab(defaultTab));
  const [form, setForm] = useState<PersistedSettingsForm>(readInitialForm);
  const [keywordMap, setLocalKeywordMap] = useState<Record<string, string>>(() => getKeywordMap());
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [matchSimulatorOpen, setMatchSimulatorOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  if (open !== prevOpen || (open && defaultTab !== prevDefaultTab)) {
    setPrevOpen(open);
    setPrevDefaultTab(defaultTab);
    if (open) {
      setActiveTab(normalizeSettingsTab(defaultTab));
      setForm(readInitialForm());
      setLocalKeywordMap(getKeywordMap());
      setJustSaved(false);
    }
  }

  const flashSaved = () => {
    setJustSaved(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
      savedTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      void isStoragePersisted().then(setPersisted);
    }
  }, [open]);

  const handleUpdateField = <K extends keyof PersistedSettingsForm>(
    key: K,
    value: PersistedSettingsForm[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (typeof localStorage !== 'undefined') {
      const clean = key === 'aiModel' ? value.trim() || DEFAULT_AI_MODEL : value.trim();
      localStorage.setItem(FORM_STORAGE_KEYS[key], clean);
    }
    flashSaved();
  };

  const handleAddKeyword = (keyword: string, category: string) => {
    setLocalKeywordMap((prev) => {
      const next = { ...prev, [keyword]: category };
      setKeywordMap(next);
      return next;
    });
    flashSaved();
  };

  const handleRemoveKeyword = (keyword: string) => {
    setLocalKeywordMap((prev) => {
      const next = { ...prev };
      delete next[keyword];
      setKeywordMap(next);
      return next;
    });
    flashSaved();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-3xl max-h-[88vh] flex flex-col gap-0 p-0 overflow-hidden rounded-[32px] bg-background border-0 shadow-[0_24px_60px_-16px_rgba(22,24,29,0.22)] ring-1 ring-black/[0.06]">
          {/* Header + Tactile 5-Tab Pill Strip */}
          <div className="px-6 pt-6 pb-5 sm:px-8 sm:pt-7 border-b border-border/45 space-y-5 shrink-0 bg-background">
            <DialogHeader className="space-y-1 text-left">
              <DialogTitle className="text-2xl font-bold tracking-[-0.025em] pr-8 text-foreground">
                Settings
              </DialogTitle>
              <DialogDescription className="text-[15px] text-muted-foreground">
                Changes save automatically as you edit.
              </DialogDescription>
            </DialogHeader>

            <nav
              aria-label="Settings sections"
              role="tablist"
              className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-[#F4F3EF] p-1"
            >
              {SETTINGS_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? tab.pillActive
                        : 'text-muted-foreground hover:text-foreground hover:bg-[#ECEAE4]/70',
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Spacious Scrollable Tab Body */}
          <div className="flex-1 overflow-y-auto min-w-0 px-6 py-6 sm:px-8 sm:py-7 bg-background">
            {activeTab === 'general' && (
              <GeneralSettingsTab
                onSaved={flashSaved}
                onOpenOnboarding={() => {
                  onOpenChange(false);
                  openOnboarding();
                }}
              />
            )}

            {activeTab === 'sync' && (
              <SyncSettingsTab
                form={form}
                onUpdateField={handleUpdateField}
                phoneSyncState={phoneSyncState}
                connectedPhones={connectedPhones}
                onPairingRegenerated={onPairingRegenerated}
                sync={sync}
                onOpenPhoneGuide={
                  onOpenGuide
                    ? () => {
                        onOpenChange(false);
                        onOpenGuide('phone-sync');
                      }
                    : undefined
                }
              />
            )}

            {activeTab === 'ai' && (
              <AiTestingSettingsTab
                form={form}
                keywordMap={keywordMap}
                onUpdateField={handleUpdateField}
                onOpenMatchSimulator={() => setMatchSimulatorOpen(true)}
              />
            )}

            {activeTab === 'keywords' && (
              <KeywordsSettingsTab
                keywordMap={keywordMap}
                onAddKeyword={handleAddKeyword}
                onRemoveKeyword={handleRemoveKeyword}
              />
            )}

            {activeTab === 'data' && (
              <DataBackupsSettingsTab
                persisted={persisted}
                sync={sync}
                onGoToSyncTab={() => setActiveTab('sync')}
                onCloseModal={() => onOpenChange(false)}
              />
            )}
          </div>

          {/* Clean Auto-Save Footer */}
          <div className="px-6 py-4 sm:px-8 border-t border-border/45 flex items-center justify-between gap-4 shrink-0 bg-[#F4F3EF]/65">
            <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <span
                className={cn(
                  'inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors duration-200',
                  justSaved ? 'bg-[#E7F8F0] text-emerald-700' : 'bg-transparent text-muted-foreground/65',
                )}
              >
                <Check className="h-3.5 w-3.5" />
              </span>
              <span className={justSaved ? 'text-emerald-800 font-semibold' : undefined}>
                {justSaved ? 'Saved' : 'All changes saved automatically'}
              </span>
            </span>

            <Button type="button" className="rounded-full px-5" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <MatchSimulatorDialog
        open={matchSimulatorOpen}
        onOpenChange={setMatchSimulatorOpen}
      />
    </>
  );
}
