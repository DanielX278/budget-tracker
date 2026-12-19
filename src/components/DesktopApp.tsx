import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import {
  LayoutDashboard,
  Wallet,
  Receipt,
  FolderKanban,
  Settings,
  BarChart3,
  Info,
  Smartphone,
  Pin,
  Globe,
  RefreshCw,
  FolderOpen,
  AlertTriangle,
  Download,
  MoreHorizontal,
} from 'lucide-react';
import { DataProvider, useData } from '@/contexts/DataContext';
import { AtmosphereProvider, useAtmosphere } from '@/contexts/AtmosphereContext';
import { CashPreviewProvider } from '@/contexts/CashPreviewContext';
import { useProjection } from '@/hooks/useProjection';
import { Dashboard } from '@/components/Dashboard';
import { AccountsManager } from '@/components/AccountsManager';
import { ProjectsManager } from '@/components/ProjectsManager';
import { TransactionsManager } from '@/components/TransactionsManager';
import { CashSummary } from '@/components/CashSummary';
import { SettingsDialog } from '@/components/SettingsDialog';
import { OnboardingDialog } from '@/components/OnboardingDialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Toaster, toast } from 'sonner';
import { formatCurrency, getDisplayRate, getReferenceCurrency } from '@/lib/currency-service';
import { identifyAccountForTransaction } from '@/lib/account-matcher';
import { cn } from '@/lib/utils';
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
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { id: 'transactions', label: 'Transactions', icon: <Receipt className="h-[18px] w-[18px]" /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban className="h-[18px] w-[18px]" /> },
  { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { id: 'accounts', label: 'Accounts', icon: <Wallet className="h-[18px] w-[18px]" /> },
];

function DesktopAppContent() {
  const {
    loading, addTransaction, updateTransaction, accounts, updateAccount, categories, recurringTransactions, transactions,
    projects, projectItems, projectCategoriesEnabled,
    baseCurrency, currencyMode, setCurrencyMode, ratesVersion, showOnboarding, openOnboarding,
    restoreFromSqliteBytes, lastReconciliationAt,
  } = useData();
  const { triggerImpulse } = useAtmosphere();
  const projection = useProjection();
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [pendingProjectId, setPendingProjectId] = useState<string | null>(null);
  const [pendingOpenAddEstimate, setPendingOpenAddEstimate] = useState(false);
  const handleOpenProject = useCallback((projectId: string) => {
    setPendingProjectId(projectId);
    setCurrentView('projects');
  }, []);
  const handleConsumePendingProject = useCallback(() => {
    setPendingProjectId(null);
  }, []);
  const handleOpenAddEstimate = useCallback(() => {
    setPendingOpenAddEstimate(true);
    setCurrentView('transactions');
  }, []);
  const handleConsumePendingAddEstimate = useCallback(() => {
    setPendingOpenAddEstimate(false);
  }, []);
  const [previousView, setPreviousView] = useState<Exclude<View, 'guide'>>('dashboard');
  const [guideInitialPage, setGuideInitialPage] = useState<InfoPageId>('hub');
  const [onboardingPausedForGuide, setOnboardingPausedForGuide] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDefaultTab, setSettingsDefaultTab] = useState<SettingsTabInput>('general');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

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
    triggerImpulse,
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
      triggerImpulse,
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
    triggerImpulse,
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
        const res = await autoImportPhoneCapture(item, {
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
        if (res.status === 'imported') {
          cur.triggerImpulse(0.9);
        }
        return res;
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
        cur.triggerImpulse(0.9);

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

  // Unified Vault Folder + Google Drive + Todoist periodic/focus sync coordinator
  const sync = useSyncCoordinator({
    loading,
    addTransaction,
    accounts,
    updateAccount,
    categoryNames: categories.map(c => c.name),
    baseCurrency,
    currentCashInBase: projection.currentCash,
    lastReconciliationAt,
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

  const phoneTitle =
    connectedPhones > 0
      ? `${connectedPhones} paired phone connected via P2P`
      : hasPairedPhone
        ? 'Phone paired, not live right now — click to open Sync settings'
        : 'No phone paired yet — click to pair your phone in Sync settings';

  const fxTooltip = `1 ${refCurrency} = ${displayRate} ${baseCurrency} · ${
    currencyMode === 'live' ? 'Live ECB rates (click for Fixed)' : 'Fixed offline rates (click for Live)'
  }`;

  const vaultLabel =
    sync.vaultStatus === 'connected' && sync.gdriveStatus === 'connected'
      ? `Vault (${sync.vaultFolderName ?? 'vault'}) + Google Drive connected — click to sync`
      : sync.vaultStatus === 'connected'
        ? `Vault connected (${sync.vaultFolderName ?? 'vault'}) — click to sync`
        : sync.gdriveStatus === 'connected'
          ? `Google Drive connected (${sync.gdriveEmail ?? 'Budget Tracker/'}) — click to sync`
          : sync.vaultStatus === 'needs_permission'
            ? `Reconnect Vault folder "${sync.vaultFolderName ?? ''}"`
            : sync.gdriveStatus === 'needs_reconnect'
              ? 'Google Drive session expired — click to reconnect'
              : 'Local SQLite (IndexedDB)';

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Left Tactile Navigation Rail (lg+) */}
      <aside
        aria-label="Workspace navigation and controls"
        className="fixed left-3 top-3 bottom-3 z-40 hidden lg:flex w-[88px] flex-col items-center justify-between rounded-[32px] bg-[#F4F3EF] py-3 px-1.5 select-none"
      >
        {/* Top: Living Brand Mark + Compact CashSummary Trigger */}
        <div className="flex flex-col items-center gap-2 shrink-0">
          <CashSummary
            variant="rail"
            showCompactReadout={currentView !== 'dashboard' && currentView !== 'guide'}
            onGoDashboard={currentView !== 'dashboard' ? () => setCurrentView('dashboard') : undefined}
          />
        </div>

        {/* Middle: Primary Workspace Navigation */}
        <nav
          aria-label="Primary navigation"
          className="flex flex-col items-center gap-1.5 w-full my-auto py-2"
        >
          {NAV_ITEMS.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCurrentView(item.id)}
                aria-current={active ? 'page' : undefined}
                title={item.label}
                className="group flex flex-col items-center justify-center gap-1 w-full py-1 rounded-2xl transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    'inline-flex h-8 w-12 items-center justify-center rounded-full transition-[background-color,color,box-shadow,transform] duration-200 active:scale-[0.96]',
                    active
                      ? 'bg-white text-foreground shadow-[0_2px_10px_-2px_rgba(22,24,29,0.12)]'
                      : 'text-muted-foreground group-hover:bg-[#ECEAE4] group-hover:text-foreground',
                  )}
                >
                  {item.icon}
                </span>
                <span
                  className={cn(
                    'text-xs leading-none tracking-[-0.02em] transition-colors',
                    active
                      ? 'font-semibold text-foreground'
                      : 'font-medium text-muted-foreground group-hover:text-foreground',
                  )}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom: Unified Status & Utility Cluster */}
        <div className="flex flex-col items-center gap-1.5 w-full pt-2 border-t border-border/50 shrink-0">
          {/* Vault Sync / Reconnect */}
          {sync.vaultStatus === 'needs_permission' && (
            <button
              type="button"
              onClick={() => void sync.reconnectVault()}
              title={vaultLabel}
              aria-label="Reconnect Vault folder"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FEF5E4] text-amber-800 hover:bg-amber-100 active:scale-[0.97] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FolderOpen className="h-4 w-4" />
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-700" aria-hidden="true" />
            </button>
          )}
          {(sync.vaultStatus === 'connected' || sync.gdriveStatus === 'connected') && (
            <button
              type="button"
              disabled={sync.isSyncing}
              onClick={() => void sync.syncNow(true)}
              title={vaultLabel}
              aria-label={sync.isSyncing ? 'Syncing inbox' : 'Sync inbox now'}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#E6FAF6] text-teal-800 hover:bg-teal-100/80 active:scale-[0.97] transition-colors cursor-pointer disabled:opacity-55 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className={cn('h-4 w-4', sync.isSyncing && 'animate-spin')} />
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-teal-700" aria-hidden="true" />
            </button>
          )}
          {sync.vaultStatus !== 'needs_permission' && sync.gdriveStatus === 'needs_reconnect' && (
            <button
              type="button"
              onClick={() => openSettingsTab('sync')}
              title={vaultLabel}
              aria-label="Reconnect Google Drive"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FEF5E4] text-amber-800 hover:bg-amber-100 active:scale-[0.97] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className="h-4 w-4" />
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-700" aria-hidden="true" />
            </button>
          )}

          {/* Phone P2P Live status */}
          <button
            type="button"
            onClick={() => openSettingsTab('sync')}
            title={phoneTitle}
            aria-label={
              connectedPhones > 0
                ? 'Phone live via P2P'
                : hasPairedPhone
                  ? 'Phone paired (offline)'
                  : 'Pair phone'
            }
            className={cn(
              'relative inline-flex h-9 w-9 items-center justify-center rounded-full active:scale-[0.97] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              connectedPhones > 0
                ? 'bg-[#E7F8F0] text-emerald-800 hover:bg-emerald-100/80'
                : 'text-muted-foreground hover:bg-[#ECEAE4] hover:text-foreground',
            )}
          >
            <Smartphone className="h-4 w-4" />
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-[#F4F3EF]',
                connectedPhones > 0
                  ? 'bg-emerald-700 ring-[#E7F8F0]'
                  : hasPairedPhone
                    ? 'bg-foreground/35'
                    : 'bg-foreground/20',
              )}
            />
          </button>

          {/* Live / Fixed FX Rate Toggle */}
          <button
            type="button"
            onClick={toggleCurrencyMode}
            title={fxTooltip}
            aria-label={`FX rate mode: ${currencyMode === 'live' ? 'Live rates' : 'Fixed rates'}. 1 ${refCurrency} equals ${displayRate} ${baseCurrency}`}
            className="inline-flex items-center justify-center gap-1 rounded-full px-2.5 h-7 bg-white/85 hover:bg-white text-xs font-mono font-medium text-foreground tabular-nums shadow-[0_1px_3px_rgba(22,24,29,0.06)] active:scale-[0.97] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {currencyMode === 'hardcoded' ? (
              <Pin className="h-3 w-3 text-muted-foreground shrink-0" />
            ) : (
              <Globe className="h-3 w-3 text-sky-700 shrink-0" />
            )}
            <span>{currencyMode === 'hardcoded' ? 'Fix' : 'Live'}</span>
          </button>

          {/* Info & Settings row */}
          <div className="flex items-center justify-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={toggleGuideView}
              title="Help & Setup Guide"
              aria-label="Help & Setup Guide"
              aria-pressed={currentView === 'guide'}
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-full active:scale-[0.96] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                currentView === 'guide'
                  ? 'bg-[#16181D] text-white'
                  : 'text-muted-foreground hover:bg-[#ECEAE4] hover:text-foreground',
              )}
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => openSettingsTab('general')}
              title="Settings"
              aria-label="Settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-[#ECEAE4] hover:text-foreground active:scale-[0.96] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chromeless-Top Viewport Column (offset cleanly for lg+ rail) */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[104px]">
        {/* Newer Disk Vault Banner (borderless M3 triage strip) */}
        {sync.pendingDiskVault && (
          <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-7 lg:px-10 pt-5">
            <div className="rounded-3xl bg-[#FEF5E4] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  Newer vault database found in{' '}
                  <strong className="font-mono">{sync.pendingDiskVault.folderName}/vault/budget.sqlite</strong> (updated{' '}
                  <span className="tabular-nums">
                    {new Date(sync.pendingDiskVault.diskUpdatedAt).toLocaleString()}
                  </span>
                  ).
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs gap-1.5 rounded-full"
                  onClick={() => void sync.restoreFromDiskVault()}
                >
                  <Download className="h-3.5 w-3.5" />
                  Load From Disk
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 text-xs rounded-full bg-white hover:bg-white/90"
                  onClick={() => void sync.overwriteDiskVault()}
                >
                  Keep Browser DB
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Main View Canvas: immediate top-of-viewport data legibility */}
        <main className="flex-1 flex flex-col w-full max-w-[1200px] mx-auto px-4 sm:px-7 lg:px-10 pt-6 sm:pt-8 pb-28 lg:pb-8">
          {currentView === 'dashboard' && (
            <Dashboard
              onOpenProject={handleOpenProject}
              onAddSpendingEstimate={handleOpenAddEstimate}
            />
          )}
          {currentView === 'analytics' && (
            <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading analytics…</div>}>
              <Analytics />
            </Suspense>
          )}
          {currentView === 'accounts' && <AccountsManager />}
          {currentView === 'projects' && (
            <ProjectsManager
              initialProjectId={pendingProjectId}
              onInitialProjectConsumed={handleConsumePendingProject}
            />
          )}
          {currentView === 'transactions' && (
            <TransactionsManager
              initialOpenAddEstimate={pendingOpenAddEstimate}
              onInitialOpenAddEstimateConsumed={handleConsumePendingAddEstimate}
            />
          )}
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
      </div>

      {/* Narrow / Tablet Centered Bottom Floating Pill Dock (< lg) */}
      <nav
        aria-label="Mobile primary navigation"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 lg:hidden flex items-center gap-1 rounded-full bg-white/92 backdrop-blur-md p-1.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.18)] ring-1 ring-black/[0.06] max-w-[calc(100vw-20px)]"
      >
        <CashSummary
          variant="dock"
          onGoDashboard={currentView !== 'dashboard' ? () => setCurrentView('dashboard') : undefined}
        />

        <span className="h-5 w-px bg-border/60 mx-0.5 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCurrentView(item.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full text-xs font-semibold transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-[#16181D] text-white'
                    : 'text-muted-foreground hover:bg-[#F4F3EF] hover:text-foreground',
                )}
              >
                {item.icon}
                <span className="hidden md:inline">{item.label}</span>
              </button>
            );
          })}
        </div>

        <span className="h-5 w-px bg-border/60 mx-0.5 shrink-0" aria-hidden="true" />

        {/* Utility popover for FX, Vault Sync, Phone Sync, and Guide on < lg */}
        <Popover open={mobileMoreOpen} onOpenChange={setMobileMoreOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Sync, FX rates, and guide"
              title="Sync, FX rates, and guide"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[#F4F3EF] hover:text-foreground transition-colors cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MoreHorizontal className="h-4 w-4" />
              {(connectedPhones > 0 || sync.vaultStatus === 'needs_permission') && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white',
                    sync.vaultStatus === 'needs_permission' ? 'bg-amber-700' : 'bg-emerald-700',
                  )}
                />
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={12}
            className="w-64 rounded-3xl border-0 bg-white p-3 space-y-1.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.18)] ring-1 ring-black/[0.06]"
          >
            {sync.vaultStatus === 'needs_permission' && (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  void sync.reconnectVault();
                }}
                className="w-full flex items-center justify-between gap-2 rounded-2xl bg-[#FEF5E4] px-3 py-2.5 text-xs font-semibold text-amber-900 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-amber-700" />
                  Reconnect Vault
                </span>
              </button>
            )}
            {sync.vaultStatus === 'connected' && (
              <button
                type="button"
                disabled={sync.isSyncing}
                onClick={() => {
                  setMobileMoreOpen(false);
                  void sync.syncNow(true);
                }}
                className="w-full flex items-center justify-between gap-2 rounded-2xl bg-[#E6FAF6] px-3 py-2.5 text-xs font-semibold text-teal-900 cursor-pointer disabled:opacity-55"
              >
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className={cn('h-4 w-4 text-teal-700', sync.isSyncing && 'animate-spin')} />
                  {sync.isSyncing ? 'Syncing vault…' : 'Sync Vault Now'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                openSettingsTab('sync');
              }}
              className={cn(
                'w-full flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                connectedPhones > 0
                  ? 'bg-[#E7F8F0] text-emerald-900'
                  : 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]',
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Smartphone className="h-4 w-4" />
                {connectedPhones > 0
                  ? 'Phone live (P2P)'
                  : hasPairedPhone
                    ? 'Phone offline'
                    : 'Pair phone'}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'h-2 w-2 rounded-full',
                  connectedPhones > 0 ? 'bg-emerald-700' : 'bg-foreground/25',
                )}
              />
            </button>

            <button
              type="button"
              onClick={toggleCurrencyMode}
              className="w-full flex items-center justify-between gap-2 rounded-2xl bg-[#F4F3EF] hover:bg-[#ECEAE4] px-3 py-2.5 text-xs transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                {currencyMode === 'hardcoded' ? (
                  <Pin className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <Globe className="h-3.5 w-3.5 text-sky-700" />
                )}
                {currencyMode === 'hardcoded' ? 'Fixed Rates' : 'Live Rates'}
              </span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                1 {refCurrency} = {displayRate}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                toggleGuideView();
              }}
              className={cn(
                'w-full flex items-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                currentView === 'guide'
                  ? 'bg-[#16181D] text-white'
                  : 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]',
              )}
            >
              <Info className="h-4 w-4" />
              <span>Help &amp; Setup Guide</span>
            </button>
          </PopoverContent>
        </Popover>

        <button
          type="button"
          onClick={() => openSettingsTab('general')}
          title="Settings"
          aria-label="Settings"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[#F4F3EF] hover:text-foreground transition-colors cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="h-4 w-4" />
        </button>
      </nav>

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
        onOpenPhoneGuide={() => openGuideView(false, 'phone-sync')}
        sync={sync}
        phoneSyncState={phoneSyncState}
        connectedPhones={connectedPhones}
        onPairingRegenerated={setDesktopPairing}
      />
    </div>
  );
}

export default function DesktopApp() {
  return (
    <DataProvider>
      <AtmosphereProvider>
        <CashPreviewProvider>
          <DesktopAppContent />
        </CashPreviewProvider>
      </AtmosphereProvider>
    </DataProvider>
  );
}
