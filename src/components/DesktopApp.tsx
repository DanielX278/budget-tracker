import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { LayoutDashboard, Wallet, Receipt, FolderKanban, Settings, BarChart3, Info, Smartphone, Pin, Globe, RefreshCw, FolderOpen, AlertTriangle, Download } from 'lucide-react';
import { DataProvider, useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { Dashboard } from '@/components/Dashboard';
import { AccountsManager } from '@/components/AccountsManager';
import { ProjectsManager } from '@/components/ProjectsManager';
import { TransactionsManager } from '@/components/TransactionsManager';
import { CashSummary } from '@/components/CashSummary';
import { SettingsDialog } from '@/components/SettingsDialog';
import { OnboardingDialog } from '@/components/OnboardingDialog';
import { Button } from '@/components/ui/button';
import { Toaster, toast } from 'sonner';
import { formatCurrency, getDisplayRate, getReferenceCurrency } from '@/lib/currency-service';
import { identifyAccountForTransaction } from '@/lib/account-matcher';
import type { CurrencyMode } from '@/lib/types';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';
import type { InfoPageId } from '@/components/info/infoTypes';
import { extractImportPayloadFromUrl } from '@/lib/receiptImport';
import { autoImportLocalReceipt, autoImportPhoneCapture } from '@/lib/receiptAutoImport';
import { useSyncCoordinator } from '@/lib/syncCoordinator';
import { isCaptureBeforeReconciliation } from '@/lib/pairingStorage';
import {
  getOrCreateDesktopPairing,
  hasDesktopPairedPhone,
  markDesktopPhonePaired,
  buildDesktopMetadata,
  startDesktopPeerHost,
  type PairingConfig,
  type SyncConnectionState,
  type SyncTransport,
} from '@/lib/phoneSync';

const Analytics = lazy(() => import('@/components/Analytics').then(m => ({ default: m.Analytics })));
const InfoArea = lazy(() => import('@/components/info/InfoArea').then(m => ({ default: m.InfoArea })));

type View = 'dashboard' | 'analytics' | 'accounts' | 'projects' | 'transactions' | 'guide';

const NAV_ITEMS: { id: Exclude<View, 'guide'>; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'transactions', label: 'Transactions', icon: <Receipt className="h-4 w-4" /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban className="h-4 w-4" /> },
  { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'accounts', label: 'Accounts', icon: <Wallet className="h-4 w-4" /> },
];

function DesktopAppContent() {
  const {
    loading, addTransaction, updateTransaction, accounts, updateAccount, categories, recurringTransactions, transactions,
    projects, projectItems, projectCategoriesEnabled,
    baseCurrency, currencyMode, setCurrencyMode, ratesVersion, showOnboarding, openOnboarding,
    restoreFromSqliteBytes, lastReconciliationAt,
  } = useData();
  const projection = useProjection();
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [previousView, setPreviousView] = useState<Exclude<View, 'guide'>>('dashboard');
  const [guideInitialPage, setGuideInitialPage] = useState<InfoPageId>('hub');
  const [onboardingPausedForGuide, setOnboardingPausedForGuide] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDefaultTab, setSettingsDefaultTab] = useState<SettingsTabInput>('general');

  const [desktopPairing, setDesktopPairing] = useState<PairingConfig>(() => getOrCreateDesktopPairing());
  const [phoneSyncState, setPhoneSyncState] = useState<SyncConnectionState>('idle');
  const [connectedPhones, setConnectedPhones] = useState(0);
  const [pairedPairId, setPairedPairId] = useState<string | null>(() =>
    hasDesktopPairedPhone(desktopPairing.pairId) ? desktopPairing.pairId : null,
  );
  const hasPairedPhone = pairedPairId === desktopPairing.pairId;

  // Keep fresh references for incoming P2P captures without restarting the WebRTC host
  const latestDataRef = useRef({
    addTransaction,
    updateTransaction,
    accounts,
    updateAccount,
    categories,
    baseCurrency,
    currentCash: projection.currentCash,
    recurringTransactions,
    transactions,
    projects,
    projectItems,
    projectCategoriesEnabled,
    lastReconciliationAt,
  });
  useEffect(() => {
    latestDataRef.current = {
      addTransaction,
      updateTransaction,
      accounts,
      updateAccount,
      categories,
      baseCurrency,
      currentCash: projection.currentCash,
      recurringTransactions,
      transactions,
      projects,
      projectItems,
      projectCategoriesEnabled,
      lastReconciliationAt,
    };
  }, [
    addTransaction,
    updateTransaction,
    accounts,
    updateAccount,
    categories,
    baseCurrency,
    projection.currentCash,
    recurringTransactions,
    transactions,
    projects,
    projectItems,
    projectCategoriesEnabled,
    lastReconciliationAt,
  ]);

  const peerHostRef = useRef<SyncTransport | null>(null);

  // Desktop WebRTC P2P listener
  useEffect(() => {
    if (loading) return;
    let active = true;
    let transport: SyncTransport | null = null;

    void startDesktopPeerHost({
      config: desktopPairing,
      getMetadata: () => {
        const cur = latestDataRef.current;
        return buildDesktopMetadata(cur.accounts, cur.baseCurrency, cur.currentCash, cur.lastReconciliationAt);
      },
      onCapture: async (item, ctx) => {
        const cur = latestDataRef.current;
        if (
          !item.importAsReconciled &&
          isCaptureBeforeReconciliation(item.createdAt, cur.lastReconciliationAt)
        ) {
          if ((ctx?.protocolVersion ?? 1) >= 2) {
            return {
              status: 'needs_reconciliation_decision',
              lastReconciliationAt: cur.lastReconciliationAt ?? undefined,
              reason: 'Captured before last balance reconciliation',
            };
          }
          return {
            status: 'unparseable',
            reason: 'Captured before last balance reconciliation — refresh Quick Capture to discard or upload as past',
          };
        }
        return autoImportPhoneCapture(item, {
          addTransaction: cur.addTransaction,
          accounts: cur.accounts,
          updateAccount: cur.updateAccount,
          categoryNames: cur.categories.map(c => c.name),
          defaultCurrency: cur.baseCurrency,
          recurringTransactions: cur.recurringTransactions,
          transactions: cur.transactions,
          projects: cur.projects,
          projectItems: cur.projectItems,
          useProjectCategories: cur.projectCategoriesEnabled,
        });
      },
      onUpdateCapture: async ({ transactionId, patch }) => {
        const cur = latestDataRef.current;
        const existing = cur.transactions.find(t => t.id === transactionId);
        if (!existing) {
          return {
            status: 'unparseable',
            reason: 'Transaction was already deleted on desktop',
          };
        }
        const matchedAccount = patch.accountHint?.trim()
          ? identifyAccountForTransaction({ description: patch.accountHint }, cur.accounts)
          : undefined;
        const nextDescription = patch.description.trim() || existing.description;
        const nextAmount = Math.round(patch.amount * 100) / 100;
        const nextAccountId =
          patch.accountHint === ''
            ? undefined
            : matchedAccount
              ? matchedAccount.id
              : existing.accountId;

        cur.updateTransaction({
          ...existing,
          amount: nextAmount,
          currency: patch.currency,
          description: nextDescription,
          type: patch.type,
          accountId: nextAccountId,
        });

        const resolvedAccName = cur.accounts.find(a => a.id === nextAccountId)?.name;
        const formattedAmt = formatCurrency(nextAmount, patch.currency);
        const summary = `${nextDescription} (${formattedAmt})`;
        toast.success(`Updated from phone: ${summary}`);

        return {
          status: 'updated',
          summary,
          transactionId: existing.id,
          amount: nextAmount,
          currency: patch.currency,
          description: nextDescription,
          txType: patch.type,
          accountName: resolvedAccName,
        };
      },
      onStateChange: (state, count) => {
        if (!active) return;
        setPhoneSyncState(state);
        setConnectedPhones(count);
        if (count > 0) {
          markDesktopPhonePaired(desktopPairing.pairId);
          setPairedPairId(desktopPairing.pairId);
        }
      },
    }).then((t) => {
      if (!active) {
        t.destroy();
        return;
      }
      transport = t;
      peerHostRef.current = t;
    });

    return () => {
      active = false;
      if (peerHostRef.current === transport) {
        peerHostRef.current = null;
      }
      transport?.destroy();
    };
  }, [loading, desktopPairing]);

  // Push live remaining balance, account, & reconciliation updates to any connected phones
  useEffect(() => {
    if (loading) return;
    void ratesVersion;
    peerHostRef.current?.broadcastMetadata?.(
      buildDesktopMetadata(accounts, baseCurrency, projection.currentCash, lastReconciliationAt),
    );
  }, [loading, accounts, baseCurrency, ratesVersion, projection.currentCash, lastReconciliationAt]);

  const refCurrency = getReferenceCurrency(baseCurrency);
  void ratesVersion;
  const displayRate = getDisplayRate(refCurrency, baseCurrency);

  const toggleCurrencyMode = useCallback(() => {
    const next: CurrencyMode = currencyMode === 'hardcoded' ? 'live' : 'hardcoded';
    setCurrencyMode(next);
  }, [currencyMode, setCurrencyMode]);

  const openGuideView = useCallback((pauseOnboarding = false, initialPage: InfoPageId = 'hub') => {
    if (currentView !== 'guide') {
      setPreviousView(currentView);
    }
    if (pauseOnboarding) {
      setOnboardingPausedForGuide(true);
    }
    setGuideInitialPage(initialPage);
    setCurrentView('guide');
  }, [currentView]);

  const toggleGuideView = useCallback(() => {
    if (currentView === 'guide') {
      setCurrentView(previousView);
    } else {
      openGuideView(showOnboarding, 'hub');
    }
  }, [currentView, previousView, openGuideView, showOnboarding]);

  const handleLaunchOnboarding = useCallback(() => {
    setOnboardingPausedForGuide(false);
    openOnboarding();
  }, [openOnboarding]);

  const openSettingsTab = useCallback((tab: SettingsTabInput) => {
    setSettingsDefaultTab(tab);
    setSettingsOpen(true);
  }, []);

  // Unified Vault Folder + Todoist periodic/focus sync coordinator
  const sync = useSyncCoordinator({
    loading,
    addTransaction,
    accounts,
    updateAccount,
    categoryNames: categories.map(c => c.name),
    baseCurrency,
    recurringTransactions,
    transactions,
    projects,
    projectItems,
    useProjectCategories: projectCategoriesEnabled,
    restoreFromSqliteBytes,
  });

  // Handle local `#import=` URL fragment (bookmarklet / iOS Share Shortcut) and PWA Share Target
  const handleUrlReceiptImport = useCallback(() => {
    if (loading || typeof window === 'undefined') return;
    const payload = extractImportPayloadFromUrl({
      hash: window.location.hash,
      search: window.location.search,
    });
    if (!payload) return;

    // Clear the hash/query params immediately so refreshing never duplicates the import
    const cleanUrl = `${window.location.pathname}${payload.source === 'share_target' ? window.location.hash : window.location.search}`;
    window.history.replaceState(null, '', cleanUrl || window.location.pathname);

    void autoImportLocalReceipt(payload.rawText, {
      addTransaction,
      accounts,
      updateAccount,
      categoryNames: categories.map(c => c.name),
      defaultCurrency: baseCurrency,
      recurringTransactions,
      transactions,
      projects,
      projectItems,
      useProjectCategories: projectCategoriesEnabled,
    });
  }, [loading, addTransaction, accounts, updateAccount, categories, baseCurrency, recurringTransactions, transactions, projects, projectItems, projectCategoriesEnabled]);

  useEffect(() => {
    if (loading) return;
    handleUrlReceiptImport();
    window.addEventListener('hashchange', handleUrlReceiptImport);
    return () => window.removeEventListener('hashchange', handleUrlReceiptImport);
  }, [loading, handleUrlReceiptImport]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          <p className="text-muted-foreground text-sm">Loading database…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Airy Translucent Top Chrome: Spacious 2-zone layout (Brand / CashSummary left, Pill Nav right) */}
      <header className="sticky top-0 z-50 w-full bg-background/88 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex h-16 items-center justify-between gap-4">
          {/* Left zone: Brand or spacious CashSummary capsule */}
          <div className="flex items-center min-w-0">
            {currentView === 'dashboard' || currentView === 'guide' ? (
              <button
                type="button"
                onClick={() => setCurrentView('dashboard')}
                className="inline-flex items-center gap-2.5 rounded-full py-1 pr-2 text-left transition-opacity hover:opacity-80 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background shrink-0"
                >
                  <Wallet className="h-3.5 w-3.5" />
                </span>
                <span className="text-[15px] font-semibold tracking-[-0.02em] text-foreground whitespace-nowrap">
                  Budget Tracker
                </span>
              </button>
            ) : (
              <CashSummary />
            )}
          </div>

          {/* Right zone: Apple-HIG Floating Pill Navigation Capsule */}
          <nav
            aria-label="Primary navigation"
            className="inline-flex items-center gap-0.5 rounded-full bg-muted p-1 shrink-0"
          >
            {NAV_ITEMS.map(item => {
              const active = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  aria-label={item.label}
                  className={
                    active
                      ? 'inline-flex items-center justify-center gap-1.5 rounded-full bg-white px-2.5 sm:px-3.5 py-1.5 text-[13px] font-semibold text-foreground shadow-[0_1px_3px_rgba(22,24,29,0.08)] transition-[color,background-color,box-shadow] duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring'
                      : 'inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  }
                >
                  {item.icon}
                  <span className="hidden md:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Newer Disk Vault Banner (borderless amber pastel strip) */}
      {sync.pendingDiskVault && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-2">
          <div className="rounded-2xl bg-amber-50/95 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
              <span>
                Newer vault database found in <strong>{sync.pendingDiskVault.folderName}/vault/budget.sqlite</strong> (updated{' '}
                {new Date(sync.pendingDiskVault.diskUpdatedAt).toLocaleString()}).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => void sync.restoreFromDiskVault()}
              >
                <Download className="h-3.5 w-3.5" />
                Load From Disk
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => void sync.overwriteDiskVault()}
              >
                Keep Browser DB
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16">
        {currentView === 'dashboard' && <Dashboard />}
        {currentView === 'analytics' && (
          <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading analytics…</div>}>
            <Analytics />
          </Suspense>
        )}
        {currentView === 'accounts' && <AccountsManager />}
        {currentView === 'projects' && <ProjectsManager />}
        {currentView === 'transactions' && <TransactionsManager />}
        {currentView === 'guide' && (
          <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading guide…</div>}>
            <InfoArea
              initialPage={guideInitialPage}
              onOpenSettings={openSettingsTab}
              onLaunchOnboarding={handleLaunchOnboarding}
              onResumeOnboarding={showOnboarding && onboardingPausedForGuide ? handleLaunchOnboarding : undefined}
              onBack={() => setCurrentView(previousView)}
              phoneSyncState={phoneSyncState}
              connectedPhones={connectedPhones}
              onPairingRegenerated={setDesktopPairing}
              sync={sync}
            />
          </Suspense>
        )}
      </main>

      {/* Quiet Borderless Footer (extra bottom space so floating bottom-right dock never obscures footer controls) */}
      <footer className="pt-6 pb-20 sm:pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 border-t border-border/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className={
                sync.vaultStatus === 'connected'
                  ? 'h-2 w-2 rounded-full bg-teal-600'
                  : 'h-2 w-2 rounded-full bg-foreground/25'
              }
            />
            <span>
              {sync.vaultStatus === 'connected'
                ? `Local SQLite Vault (${sync.vaultFolderName}/vault) · Base ${baseCurrency}`
                : `Local SQLite (IndexedDB) · Base ${baseCurrency}`}
            </span>
          </p>
          <div className="flex items-center gap-3">
            <p className="font-mono text-xs tabular-nums">1 {refCurrency} = {displayRate} {baseCurrency}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={toggleCurrencyMode}
              className="text-xs h-7 gap-1.5"
            >
              {currencyMode === 'hardcoded' ? (
                <>
                  <Pin className="h-3 w-3" />
                  <span>Fixed Rates</span>
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3" />
                  <span>Live Rates</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </footer>

      {/* Bottom-Right Floating Utility Dock: Sync, Phone, Info & Settings */}
      <aside
        aria-label="Sync, phone, info, and settings"
        className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-1 rounded-full bg-white/92 backdrop-blur-md p-1.5 shadow-[0_8px_28px_-6px_rgba(22,24,29,0.14),0_2px_6px_-2px_rgba(22,24,29,0.06)] ring-1 ring-black/[0.06]"
      >
        {sync.vaultStatus === 'needs_permission' && (
          <button
            type="button"
            onClick={() => void sync.reconnectVault()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100/80 transition-colors cursor-pointer"
            title={`Click to reconnect Vault folder "${sync.vaultFolderName ?? ''}"`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Reconnect Vault</span>
          </button>
        )}
        {sync.vaultStatus === 'connected' && (
          <button
            type="button"
            disabled={sync.isSyncing}
            onClick={() => void sync.syncNow(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
            title={`Vault folder "${sync.vaultFolderName ?? ''}" connected — click to sync inbox now`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${sync.isSyncing ? 'animate-spin text-foreground' : ''}`} />
            <span className="hidden sm:inline">{sync.isSyncing ? 'Syncing…' : 'Sync'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => openSettingsTab('sync')}
          className={
            connectedPhones > 0
              ? 'inline-flex h-8 items-center gap-2 rounded-full bg-emerald-50/90 px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80 transition-colors cursor-pointer'
              : 'inline-flex h-8 items-center gap-2 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer'
          }
          title={
            connectedPhones > 0
              ? `${connectedPhones} paired phone connected via P2P`
              : hasPairedPhone
                ? 'Phone paired, not live right now — click to open Sync settings'
                : 'No phone paired yet — click to pair your phone in Sync settings'
          }
        >
          <span
            aria-hidden="true"
            className={
              connectedPhones > 0
                ? 'h-2 w-2 rounded-full bg-emerald-600 shrink-0'
                : hasPairedPhone
                  ? 'h-2 w-2 rounded-full bg-foreground/30 shrink-0'
                  : 'h-2 w-2 rounded-full bg-foreground/20 shrink-0'
            }
          />
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">
            {connectedPhones > 0
              ? 'Phone live'
              : hasPairedPhone
                ? 'Phone offline'
                : 'Pair phone'}
          </span>
        </button>

        <span className="h-4 w-px bg-border/70 mx-0.5 shrink-0" aria-hidden="true" />

        <Button
          variant={currentView === 'guide' ? 'default' : 'ghost'}
          size="icon-sm"
          onClick={toggleGuideView}
          className={currentView === 'guide' ? '' : 'text-muted-foreground hover:text-foreground'}
          title="Help & Setup"
          aria-label="Help & Setup"
        >
          <Info className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => openSettingsTab('general')}
          className="text-muted-foreground hover:text-foreground"
          title="Settings"
          aria-label="Settings"
        >
          <Settings className="h-4 w-4" />
        </Button>
      </aside>

      <Toaster position="top-center" richColors expand={true} />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        defaultTab={settingsDefaultTab}
        phoneSyncState={phoneSyncState}
        connectedPhones={connectedPhones}
        onPairingRegenerated={setDesktopPairing}
        sync={sync}
        onOpenGuide={(topicId) => openGuideView(false, topicId ?? 'hub')}
      />

      <OnboardingDialog
        open={showOnboarding && !onboardingPausedForGuide}
        onOpenSettingsIntegrations={() => openSettingsTab('sync')}
        onOpenGuide={() => openGuideView(true, 'hub')}
      />
    </div>
  );
}

export default function DesktopApp() {
  return (
    <DataProvider>
      <DesktopAppContent />
    </DataProvider>
  );
}
