import { useState, useRef, useEffect, useMemo, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Info,
  Plus,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import {
  convertCurrency,
  formatCurrency,
  getDisplayRate,
  getReferenceCurrency,
} from '@/lib/currency-service';
import { cn, evaluateMathExpression } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import { FluxKnot } from '@/components/flux/FluxKnot';
import {
  ONBOARDING_SHAPES,
  buildCurrencyOrbitShape,
  buildRunwayCurveShape,
} from '@/components/flux/fluxShapes';
import type { FluxPaletteId } from '@/lib/oklab';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import { PhonePairingCard } from '@/components/PhonePairingCard';
import {
  VaultCurrencySnapshot,
  RunwayBridgeSnapshot,
  RunwayCadenceSnapshot,
  EnvelopeTriageSnapshot,
  CaptureSyncSnapshot,
} from '@/components/onboarding/OnboardingSnapshots';

export interface OnboardingDialogProps {
  open: boolean;
  onOpenSettingsIntegrations: () => void;
  onOpenGuide: () => void;
  sync: SyncCoordinatorState;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
}

type StepNum = 1 | 2 | 3 | 4 | 5;

const STEPS: Array<{
  num: StepNum;
  label: string;
  activePill: string;
  stageWash: string;
  palette: FluxPaletteId;
}> = [
  {
    num: 1,
    label: 'Currency',
    activePill: 'bg-[#E8F4FD] text-sky-900',
    stageWash: 'bg-[#E8F4FD]',
    palette: 'ocean',
  },
  {
    num: 2,
    label: 'Accounts',
    activePill: 'bg-[#E7F8F0] text-emerald-900',
    stageWash: 'bg-[#E7F8F0]',
    palette: 'forest',
  },
  {
    num: 3,
    label: 'Runway',
    activePill: 'bg-[#E8F4FD] text-sky-900',
    stageWash: 'bg-[#E8F4FD]',
    palette: 'portfolio',
  },
  {
    num: 4,
    label: 'Envelopes',
    activePill: 'bg-[#F3EEFF] text-violet-900',
    stageWash: 'bg-[#F3EEFF]',
    palette: 'sunset',
  },
  {
    num: 5,
    label: 'Sync',
    activePill: 'bg-[#E6FAF6] text-teal-900',
    stageWash: 'bg-[#E6FAF6]',
    palette: 'forest',
  },
];

const QUICK_CURRENCIES: Currency[] = ['CHF', 'EUR', 'USD', 'GBP'];

export function OnboardingDialog({
  open,
  onOpenSettingsIntegrations,
  onOpenGuide,
  sync,
  phoneSyncState,
  connectedPhones,
  onPairingRegenerated,
}: OnboardingDialogProps) {
  const {
    baseCurrency,
    setBaseCurrency,
    setCurrencyMode,
    ratesVersion,
    accounts,
    addAccount,
    addTransaction,
    addRecurringTransaction,
    addProject,
    addProjectItem,
    completeOnboarding,
    restoreFromBackup,
  } = useData();
  const { triggerImpulse, triggerBloom } = useAtmosphere();

  const [step, setStep] = useState<StepNum>(1);
  const [currencySelected, setCurrencySelected] = useState(false);
  const [accountName, setAccountName] = useState('Main Checking');
  const [accountCurrency, setAccountCurrency] = useState<Currency>(baseCurrency);
  const [accountBalance, setAccountBalance] = useState('1000');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setStep(1);
        completeOnboarding();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, completeOnboarding]);

  void ratesVersion;
  const refCurrency = getReferenceCurrency(baseCurrency);
  const displayRate = getDisplayRate(refCurrency, baseCurrency);

  const totalStartingCash = useMemo(
    () =>
      accounts.reduce(
        (sum, acc) => sum + convertCurrency(acc.balance, acc.currency, baseCurrency),
        0,
      ),
    [accounts, baseCurrency],
  );

  const parsedDraftBalance = useMemo(() => {
    const val = evaluateMathExpression(accountBalance);
    return Number.isNaN(val) ? null : val;
  }, [accountBalance]);

  const activeStepMeta = STEPS[step - 1];

  const activeFluxShape = useMemo(() => {
    switch (step) {
      case 1:
        return currencySelected
          ? buildCurrencyOrbitShape(baseCurrency)
          : ONBOARDING_SHAPES.vaultTorus;
      case 2:
        if (accounts.length > 0) {
          return buildRunwayCurveShape({
            currentCash: totalStartingCash,
            projectedCash: totalStartingCash + 1850,
            totalIncoming: 4200,
            totalOutgoing: 2350,
          });
        }
        return ONBOARDING_SHAPES.liquidityWave;
      case 3:
        return ONBOARDING_SHAPES.cadenceRings;
      case 4:
        return ONBOARDING_SHAPES.envelopeShield;
      case 5:
        return ONBOARDING_SHAPES.signalArcs;
    }
  }, [step, currencySelected, baseCurrency, accounts.length, totalStartingCash]);

  if (!open) return null;

  const goToStep = (next: StepNum) => {
    if (next === step) return;
    if (step === 1 && next > 1) {
      setCurrencyMode('live');
    }
    setStep(next);
    triggerImpulse(0.45);
  };

  const handleCurrencyPick = (cur: Currency) => {
    setBaseCurrency(cur);
    setAccountCurrency(cur);
    setCurrencySelected(true);
    triggerImpulse(0.5);
  };

  const handleAddStarterAccount = () => {
    const balance = evaluateMathExpression(accountBalance);
    if (!accountName.trim() || Number.isNaN(balance)) {
      toast.error('Please enter a valid account name and starting balance.');
      return;
    }
    addAccount({
      name: accountName.trim(),
      currency: accountCurrency,
      balance,
    });
    toast.success(`Added account "${accountName.trim()}"`);
    triggerImpulse(0.75);
    setAccountName('');
    setAccountBalance('0');
  };

  const handleLoadSampleData = () => {
    const cur = baseCurrency;
    const today = new Date();
    const ymd = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().split('T')[0];
    };

    addAccount({ name: 'Main Checking', currency: cur, balance: 3250 });
    addAccount({ name: 'Savings / Revolut', currency: cur === 'EUR' ? 'USD' : 'EUR', balance: 1400 });

    addTransaction({
      description: 'Monthly Salary',
      amount: 4200,
      currency: cur,
      type: 'revenue',
      date: ymd(-10),
      paid: true,
      category: 'Other',
      source: 'manual',
    });
    addTransaction({
      description: 'Supermarket Groceries',
      amount: 94.5,
      currency: cur,
      type: 'expense',
      date: ymd(-4),
      paid: true,
      category: 'Groceries',
      source: 'manual',
    });
    addTransaction({
      description: 'Train Pass',
      amount: 75,
      currency: cur,
      type: 'expense',
      date: ymd(-2),
      paid: true,
      category: 'Transport',
      source: 'manual',
    });
    addTransaction({
      description: 'Index ETF Contribution',
      amount: 400,
      currency: cur,
      type: 'investment',
      date: ymd(5),
      paid: false,
      category: 'Other',
      source: 'manual',
    });

    addRecurringTransaction({
      description: 'Salary',
      amount: 4200,
      currency: cur,
      type: 'revenue',
      frequency: 'monthly',
      startDate: ymd(15),
    });
    addRecurringTransaction({
      description: 'Rent',
      amount: 1450,
      currency: cur,
      type: 'expense',
      frequency: 'monthly',
      startDate: ymd(18),
      category: 'Housing',
    });

    const projId = addProject({ name: 'Summer Trip' });
    addProjectItem({
      projectId: projId,
      description: 'Flights & Hotel Budget',
      amount: 950,
      currency: cur,
      type: 'expense',
      paid: false,
      date: ymd(40),
      isEstimate: true,
    });

    toast.success('Sample data loaded. You can edit or clear it anytime in Settings.');
    triggerBloom({ paletteOverride: 'forest', strength: 0.85 });
    setStep(3);
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await restoreFromBackup(text);
      triggerBloom({ paletteOverride: 'forest', strength: 0.9 });
      toast.success('Backup restored');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid backup file');
    }
  };

  const handleClose = (withBloom = false) => {
    if (withBloom) {
      triggerBloom({ paletteOverride: 'forest', strength: 1.0 });
    }
    setStep(1);
    completeOnboarding();
  };

  const handleConfigurePhoneSync = () => {
    triggerBloom({ paletteOverride: 'ocean', strength: 0.9 });
    setStep(1);
    completeOnboarding();
    onOpenSettingsIntegrations();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Budget Tracker setup"
      className="fixed inset-0 z-50 h-[100dvh] w-screen overflow-y-auto bg-background text-foreground"
    >
      <div className="min-h-[100dvh] flex flex-col max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-10">
        {/* Top Studio Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 py-5 sm:py-6 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-[15px] font-bold tracking-[-0.025em] text-foreground">
              Budget Tracker
            </span>
            <span className="hidden sm:inline text-xs text-muted-foreground tabular-nums">
              Step {step} of 5
            </span>
          </div>

          {/* 5-Step Interactive Pills */}
          <nav
            aria-label="Setup steps"
            className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {STEPS.map((s) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => goToStep(s.num)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isCurrent
                      ? s.activePill
                      : isDone
                        ? 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]'
                        : 'bg-[#F4F3EF]/60 text-muted-foreground hover:text-foreground hover:bg-[#F4F3EF]',
                  )}
                >
                  <span className="tabular-nums">{s.num}</span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Guide & Skip controls */}
          <div className="order-2 lg:order-3 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="gap-1.5 rounded-full"
              onClick={onOpenGuide}
              title="Pause setup and read the full guide"
            >
              <Info className="h-3.5 w-3.5" />
              <span>Guide</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground hover:text-foreground"
              onClick={() => handleClose(false)}
            >
              Skip setup
            </Button>
          </div>
        </header>

        {/* Main Split-Stage Grid */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center py-4 lg:py-6">
          {/* Left Pane: Editorial Copy & Controls */}
          <div className="lg:col-span-5 space-y-6">
            {step === 1 && (
              <>
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
                    Your finances stay on this device.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-muted-foreground max-w-[46ch]">
                    Pick your main reporting currency. You can still hold accounts and log expenses in any currency — forecasts convert live into {baseCurrency}.
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Quick-pick currency chips */}
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Popular currencies">
                    {QUICK_CURRENCIES.map((cur) => {
                      const active = baseCurrency === cur;
                      return (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => handleCurrencyPick(cur)}
                          aria-pressed={active}
                          className={cn(
                            'rounded-full px-4 py-2 text-xs font-semibold font-mono transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'bg-[#16181D] text-white'
                              : 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]',
                          )}
                        >
                          {cur}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2 max-w-sm">
                    <Label htmlFor="onboard-currency" className="text-xs font-semibold text-foreground">
                      All supported currencies
                    </Label>
                    <Select
                      value={baseCurrency}
                      onValueChange={(v) => handleCurrencyPick(v as Currency)}
                    >
                      <SelectTrigger id="onboard-currency" className="h-11 rounded-2xl bg-[#F4F3EF] border-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c} — {CURRENCY_NAMES[c]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Backup Restore Strip */}
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      Moving from another browser or backup?
                    </span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleRestoreFile}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="bg-white hover:bg-white/90 rounded-full gap-1.5 shrink-0 shadow-[0_1px_3px_rgba(22,24,29,0.06)]"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restore .json</span>
                    </Button>
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
                    Set your starting cash.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-muted-foreground max-w-[46ch]">
                    Add one or more checking, savings, or cash accounts. Balance fields accept inline math like <code className="font-mono text-xs bg-[#F4F3EF] px-1.5 py-0.5 rounded-md">1200+450</code>.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="rounded-3xl bg-[#F4F3EF] p-4 sm:p-5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5">
                        <Label htmlFor="onboard-acc-name" className="sr-only">
                          Account name
                        </Label>
                        <Input
                          id="onboard-acc-name"
                          placeholder="Account name (e.g. Checking)"
                          value={accountName}
                          onChange={(e) => setAccountName(e.target.value)}
                          className="bg-white border-0 rounded-xl h-10"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <Label htmlFor="onboard-acc-currency" className="sr-only">
                          Account currency
                        </Label>
                        <Select
                          value={accountCurrency}
                          onValueChange={(v) => setAccountCurrency(v as Currency)}
                        >
                          <SelectTrigger
                            id="onboard-acc-currency"
                            className="bg-white border-0 rounded-xl h-10"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SUPPORTED_CURRENCIES.map((c) => (
                              <SelectItem key={c} value={c}>
                                {c}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="sm:col-span-4">
                        <Label htmlFor="onboard-acc-balance" className="sr-only">
                          Starting balance
                        </Label>
                        <MathInput
                          id="onboard-acc-balance"
                          value={accountBalance}
                          onValueChange={setAccountBalance}
                          placeholder="Balance"
                          className="bg-white border-0 rounded-xl h-10"
                        />
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      className="w-full rounded-full gap-1.5 h-10"
                      onClick={handleAddStarterAccount}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add account</span>
                    </Button>
                  </div>

                  {accounts.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-muted-foreground tabular-nums">
                        Added accounts ({accounts.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {accounts.map((a) => (
                          <span
                            key={a.id}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F8F0] px-3 py-1 text-xs font-semibold text-emerald-900 tabular-nums"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            <span>
                              {a.name} ({formatCurrency(a.balance, a.currency)})
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      Prefer to explore with realistic numbers first?
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="bg-white hover:bg-white/90 rounded-full gap-1.5 shrink-0 shadow-[0_1px_3px_rgba(22,24,29,0.06)]"
                      onClick={handleLoadSampleData}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Load Sample Data</span>
                    </Button>
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
                    See your cash runway ahead.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-muted-foreground max-w-[46ch]">
                    Dashboard projects your balance from 1 to 24 months ahead by combining current liquidity with three scheduled streams.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 space-y-1">
                    <p className="text-sm font-semibold text-foreground">Recurring schedules</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Salaries, rent, and subscriptions project automatically across every future horizon.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 space-y-1">
                    <p className="text-sm font-semibold text-foreground">Daily prorated estimates</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Variable budgets like groceries or dining shrink day by day as the month passes so you never double-count spent days.
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Try switching the horizon pills on the right preview to see how each window recalculates.
                  </p>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
                    Plan trips and absorb surprises.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-muted-foreground max-w-[46ch]">
                    Group multi-part goals into Project Envelopes with nested estimates, an automatic safety cushion, and receipt matching.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 space-y-1">
                    <p className="text-sm font-semibold text-foreground">10% Emergency Buffer</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      When an individual estimate runs over, the buffer absorbs the overrun without inflating your total forecast.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3.5 space-y-1">
                    <p className="text-sm font-semibold text-foreground">Smart Match Triage</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Imported expenses matching a planned bill or project item merge in one click instead of duplicating.
                    </p>
                  </div>
                </div>
              </>
            )}

            {step === 5 && (
              <>
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
                    Log on the go. Keep a local vault.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-muted-foreground max-w-[46ch]">
                    Create a synced vault folder so phone captures land in an inbox on their own, then pair your phone with one QR scan for instant capture.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="rounded-3xl bg-[#F4F3EF] p-4 sm:p-5 space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">Synced vault folder</p>
                      <p className="text-sm leading-relaxed text-foreground/75">
                        Pick where it should live. We create a <strong className="text-foreground">Budget Tracker</strong> folder there with an <code className="font-mono">inbox</code> folder inside, which your phone drops captures into.
                      </p>
                    </div>

                    {!sync.vaultSupported ? (
                      <p className="rounded-2xl bg-white px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                        Folder sync needs Chrome, Edge, Brave or Arc on desktop. You can still pair your phone below.
                      </p>
                    ) : sync.vaultStatus === 'connected' ? (
                      <div className="space-y-2">
                        <div className="rounded-2xl bg-[#E7F8F0] px-3.5 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                            <p className="text-sm font-semibold text-emerald-900 truncate">
                              <code className="font-mono">{sync.vaultFolderName}/</code> is ready
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="bg-white hover:bg-white/90 rounded-full shrink-0 shadow-[0_1px_3px_rgba(22,24,29,0.06)]"
                            onClick={() => void sync.connectVault()}
                          >
                            Change location
                          </Button>
                        </div>
                        {sync.vaultCloudHint?.confident ? (
                          <p className="rounded-2xl bg-white px-3.5 py-3 text-xs leading-relaxed text-foreground/80">
                            Inside {sync.vaultCloudHint.label}, so your phone can reach it.
                          </p>
                        ) : sync.vaultCloudHint ? (
                          <div className="rounded-2xl bg-amber-50 px-3.5 py-3 flex items-start gap-2 text-xs leading-relaxed text-amber-950">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                            <p>
                              Can’t confirm that “{sync.vaultCloudHint.pickedName}” syncs. Browsers hide the full path. For phone sync, choose a location inside iCloud Drive, OneDrive, Google Drive or Dropbox.
                            </p>
                          </div>
                        ) : null}
                      </div>
                    ) : sync.vaultStatus === 'needs_permission' ? (
                      <Button type="button" size="sm" className="rounded-full gap-1.5" onClick={() => void sync.reconnectVault()}>
                        <FolderOpen className="h-3.5 w-3.5" />
                        <span>Reconnect {sync.vaultFolderName ?? 'folder'}</span>
                      </Button>
                    ) : (
                      <Button type="button" size="sm" className="rounded-full gap-1.5" onClick={() => void sync.connectVault()}>
                        <FolderOpen className="h-3.5 w-3.5" />
                        <span>Create synced vault folder</span>
                      </Button>
                    )}
                  </div>

                  <PhonePairingCard
                    compact
                    connectionState={phoneSyncState}
                    connectedPhones={connectedPhones}
                    onPairingRegenerated={onPairingRegenerated}
                  />
               </div>
              </>
            )}
          </div>

          {/* Right Pane: Material-You Rounded-[40px] Kinetic Stage + Live Snapshot */}
          <div className="lg:col-span-7">
            <div
              className={cn(
                'rounded-[40px] p-5 sm:p-7 lg:p-8 space-y-5 transition-colors duration-500',
                activeStepMeta.stageWash,
              )}
            >
              <div className="relative flex items-center justify-center">
                <FluxKnot
                  shape={activeFluxShape}
                  palette={activeStepMeta.palette}
                  energy={step === 4 ? 'lively' : 'calm'}
                  interactive
                  className="h-40 sm:h-48 lg:h-52 w-full"
                  ariaLabel={`Geometric kinetic sculpture for step ${step}: ${activeStepMeta.label}`}
                />
              </div>

              {step === 1 && (
                <VaultCurrencySnapshot
                  baseCurrency={baseCurrency}
                  refCurrency={refCurrency}
                  displayRate={displayRate}
                />
              )}

              {step === 2 && (
                <RunwayBridgeSnapshot
                  baseCurrency={baseCurrency}
                  accounts={accounts}
                  draftName={accountName}
                  draftCurrency={accountCurrency}
                  draftBalance={parsedDraftBalance}
                />
              )}

              {step === 3 && (
                <RunwayCadenceSnapshot
                  baseCurrency={baseCurrency}
                  startingCash={totalStartingCash}
                  hasRealAccounts={accounts.length > 0}
                  onInteract={() => triggerImpulse(0.45)}
                />
              )}

              {step === 4 && (
                <EnvelopeTriageSnapshot
                  baseCurrency={baseCurrency}
                  onInteract={() => triggerImpulse(0.55)}
                />
              )}

              {step === 5 && (
                <CaptureSyncSnapshot
                  baseCurrency={baseCurrency}
                  currentCash={totalStartingCash}
                  onInteract={() => triggerImpulse(0.4)}
                />
              )}
            </div>
          </div>
        </div>

        {/* Bottom Action Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 py-5 sm:py-6 border-t border-border/45 shrink-0">
          <div>
            {step > 1 ? (
              <Button
                type="button"
                variant="ghost"
                className="rounded-full gap-1.5"
                onClick={() => goToStep((step - 1) as StepNum)}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Takes about one minute · Editable anytime in Settings
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {step < 5 ? (
              <Button
                type="button"
                className="rounded-full gap-1.5 px-6"
                onClick={() => goToStep((step + 1) as StepNum)}
              >
                <span>
                  {step === 2 && accounts.length === 0 ? 'Skip accounts for now' : 'Continue'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="rounded-full gap-1.5"
                  onClick={handleConfigurePhoneSync}
                >
                  <Smartphone className="h-4 w-4" />
                  <span>Configure Phone Sync</span>
                </Button>
                <Button
                  type="button"
                  className="rounded-full gap-1.5 px-6"
                  onClick={() => handleClose(true)}
                >
                  <span>Enter Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
