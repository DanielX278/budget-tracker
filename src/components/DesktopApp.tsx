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
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 flex h-14 items-center justify-between">
          {/* Left side: Title or CashSummary */}
          <div className="flex items-center">
            {currentView === 'dashboard' || currentView === 'guide' ? (
              <h1 className="text-lg font-semibold tracking-tight">Budget Tracker</h1>
            ) : (
              <CashSummary />
            )}
          </div>

          {/* Right side: Navigation */}
          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map(item => {
              const active = currentView === item.id;
              return (
                <Button
                  key={item.id}
                  variant={active ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setCurrentView(item.id)}
                  className={
                    active
                      ? 'gap-1.5 hidden sm:flex font-medium text-foreground'
                      : 'gap-1.5 hidden sm:flex text-muted-foreground hover:text-foreground'
                  }
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Button>
              );
            })}
            {/* Mobile View Icons Only */}
            {NAV_ITEMS.map(item => {
              const active = currentView === item.id;
              return (
                <Button
                  key={`mobile-${item.id}`}
                  variant={active ? 'secondary' : 'ghost'}
                  size="icon"
                  onClick={() => setCurrentView(item.id)}
                  className={
                    active
                      ? 'sm:hidden text-foreground'
                      : 'sm:hidden text-muted-foreground hover:text-foreground'
                  }
                  title={item.label}
                  aria-label={item.label}
                >
                  {item.icon}
                </Button>
              );
            })}
            <div className="w-px h-5 bg-border mx-1" />
            {sync.vaultStatus === 'needs_permission' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void sync.reconnectVault()}
                className="h-8 gap-1.5 text-xs text-amber-600 dark:text-amber-400 px-2"
                title={`Click to reconnect Vault folder "${sync.vaultFolderName ?? ''}"`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Reconnect Vault</span>
              </Button>
            )}
            {sync.vaultStatus === 'connected' && (
              <Button
                variant="ghost"
                size="sm"
                disabled={sync.isSyncing}
                onClick={() => void sync.syncNow(true)}
                className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2"
                title={`Vault folder "${sync.vaultFolderName ?? ''}" connected — click to sync inbox now`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${sync.isSyncing ? 'animate-spin text-primary' : ''}`} />
                <span className="hidden lg:inline">{sync.isSyncing ? 'Syncing…' : 'Sync'}</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => openSettingsTab('sync')}
              className={
                connectedPhones > 0
                  ? 'h-8 gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 px-2'
                  : 'h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2'
              }
              title={
                connectedPhones > 0
                  ? `${connectedPhones} paired phone connected via P2P`
                  : hasPairedPhone
                    ? 'Phone paired, not live right now — click to open Sync settings'
                    : 'No phone paired yet — click to pair your phone in Sync settings'
              }
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden md:inline">
                {connectedPhones > 0
                  ? 'Phone live'
                  : hasPairedPhone
                    ? 'Phone offline'
                    : 'Phone unpaired'}
              </span>
            </Button>
            <Button
              variant={currentView === 'guide' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={toggleGuideView}
              className={currentView === 'guide' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}
              title="Guide & Phone Sync Info"
              aria-label="Guide & Phone Sync Info"
            >
              <Info className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => openSettingsTab('general')}
              className="text-muted-foreground hover:text-foreground"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </nav>
        </div>
      </header>

      {/* Newer Disk Vault Banner (when opening a browser pointing to an existing newer vault/budget.sqlite) */}
      {sync.pendingDiskVault && (
        <div className="border-b border-amber-500/30 bg-amber-500/10">
          <div className="container mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Newer vault database found in <strong>{sync.pendingDiskVault.folderName}/vault/budget.sqlite</strong> (updated{' '}
                {new Date(sync.pendingDiskVault.diskUpdatedAt).toLocaleString()}).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs gap-1.5"
                onClick={() => void sync.restoreFromDiskVault()}
              >
                <Download className="h-3.5 w-3.5" />
                Load From Disk
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => void sync.overwriteDiskVault()}
              >
                Keep Browser DB
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 container mx-auto px-4 py-8">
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

      {/* Footer */}
      <footer className="border-t py-4">
        <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <p>
            {sync.vaultStatus === 'connected'
              ? `Local SQLite Vault (${sync.vaultFolderName}/vault) · Base: ${baseCurrency}`
              : `Local SQLite persistence (IndexedDB) · Base: ${baseCurrency}`}
          </p>
          <div className="flex items-center gap-3">
            <p className="tabular-nums">1 {refCurrency} = {displayRate} {baseCurrency}</p>
            <Button
              variant="outline"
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

      <Toaster position="bottom-right" richColors expand={true} />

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
