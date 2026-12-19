import { useState, useRef, useEffect, useMemo, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { cn, evaluateMathExpression } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import {
  UpcomingPlanPreview,
  ProjectsPreview,
  PhoneAutomationsStep,
  ReviewMatchPreview,
} from '@/components/onboarding/OnboardingSnapshots';

export interface OnboardingDialogProps {
  open: boolean;
  onOpenSettingsIntegrations: () => void;
  onOpenGuide: () => void;
  onOpenPhoneGuide?: () => void;
  sync: SyncCoordinatorState;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
}

type StepNum = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS: Array<{ num: StepNum; label: string }> = [
  { num: 1, label: 'Start' },
  { num: 2, label: 'Accounts' },
  { num: 3, label: 'Plan' },
  { num: 4, label: 'Projects' },
  { num: 5, label: 'Phone' },
  { num: 6, label: 'Auto-match' },
];

const QUICK_CURRENCIES: Currency[] = ['CHF', 'EUR', 'USD', 'GBP'];

interface DraftAccountRow {
  key: string;
  existingId?: string;
  name: string;
  currency: Currency;
  balance: string;
}

function makeEmptyRow(currency: Currency, seq: number): DraftAccountRow {
  return {
    key: `draft-${seq}`,
    name: '',
    currency,
    balance: '',
  };
}

export function OnboardingDialog({
  open,
  sync,
  phoneSyncState,
  connectedPhones,
}: OnboardingDialogProps) {
  const {
    baseCurrency,
    setBaseCurrency,
    setCurrencyMode,
    ratesVersion,
    accounts,
    addAccount,
    updateAccount,
    deleteAccount,
    completeOnboarding,
    restoreFromBackup,
  } = useData();

  const [step, setStep] = useState<StepNum>(1);
  const nextRowSeqRef = useRef(2);
  const [draftRows, setDraftRows] = useState<DraftAccountRow[]>(() => [
    makeEmptyRow(baseCurrency, 1),
  ]);
  const [pendingFocusKey, setPendingFocusKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingSampleSyncRef = useRef(false);

  // Seed draft accounts whenever the dialog opens
  useEffect(() => {
    if (!open) return;
    setStep(1);
    if (accounts.length > 0) {
      setDraftRows(
        accounts.map((a) => ({
          key: a.id,
          existingId: a.id,
          name: a.name,
          currency: a.currency,
          balance: String(a.balance),
        })),
      );
    } else {
      const seq = nextRowSeqRef.current++;
      setDraftRows([makeEmptyRow(baseCurrency, seq)]);
    }
    // Intentionally seed only when onboarding transitions to open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Re-sync draft rows with committed accounts when returning to Step 2
  const syncDraftsFromAccounts = () => {
    if (accounts.length > 0) {
      setDraftRows(
        accounts.map((a) => ({
          key: a.id,
          existingId: a.id,
          name: a.name,
          currency: a.currency,
          balance: String(a.balance),
        })),
      );
    } else {
      const seq = nextRowSeqRef.current++;
      setDraftRows([makeEmptyRow(baseCurrency, seq)]);
    }
  };

  // Populate Step 2 draft rows right after sample accounts are added
  useEffect(() => {
    if (!pendingSampleSyncRef.current || accounts.length === 0) return;
    pendingSampleSyncRef.current = false;
    setDraftRows(
      accounts.map((a) => ({
        key: a.id,
        existingId: a.id,
        name: a.name,
        currency: a.currency,
        balance: String(a.balance),
      })),
    );
  }, [accounts]);

  // Focus newly added account row input
  useEffect(() => {
    if (!pendingFocusKey) return;
    const el = nameInputRefs.current[pendingFocusKey];
    if (el) {
      el.focus();
      setPendingFocusKey(null);
    }
  }, [pendingFocusKey, draftRows]);

  // Lock body scroll & support Escape to close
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

  // Keep scroll at top when switching steps
  useEffect(() => {
    if (!open) return;
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [step, open]);

  void ratesVersion;

  // Live total cash across draft rows (Step 2) or committed accounts (Steps 3+)
  const { liveDraftTotal, activeDraftCount } = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const row of draftRows) {
      const hasName = row.name.trim().length > 0;
      const hasBal = row.balance.trim().length > 0;
      if (!hasName && !hasBal) continue;
      count += 1;
      if (hasBal) {
        const val = evaluateMathExpression(row.balance);
        if (!Number.isNaN(val)) {
          total += convertCurrency(val, row.currency, baseCurrency);
        }
      }
    }
    return { liveDraftTotal: total, activeDraftCount: count };
  }, [draftRows, baseCurrency]);

  const committedTotal = useMemo(
    () =>
      accounts.reduce(
        (sum, acc) => sum + convertCurrency(acc.balance, acc.currency, baseCurrency),
        0,
      ),
    [accounts, baseCurrency],
  );

  const effectiveStartingCash = accounts.length > 0 ? committedTotal : liveDraftTotal;
  const hasRealCash = accounts.length > 0 || activeDraftCount > 0;

  if (!open) return null;

  const handleCurrencyPick = (cur: Currency) => {
    setBaseCurrency(cur);
    setDraftRows((prev) =>
      prev.map((row) =>
        !row.existingId && !row.name.trim() && !row.balance.trim()
          ? { ...row, currency: cur }
          : row,
      ),
    );
  };

  const handleUpdateDraftRow = (
    key: string,
    patch: Partial<Pick<DraftAccountRow, 'name' | 'currency' | 'balance'>>,
  ) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const handleAddDraftRow = () => {
    const seq = nextRowSeqRef.current++;
    const nextRow = makeEmptyRow(baseCurrency, seq);
    setDraftRows((prev) => [...prev, nextRow]);
    setPendingFocusKey(nextRow.key);
  };

  const handleRemoveDraftRow = (key: string) => {
    setDraftRows((prev) => {
      if (prev.length <= 1) {
        return [makeEmptyRow(baseCurrency, nextRowSeqRef.current++)];
      }
      return prev.filter((row) => row.key !== key);
    });
  };

  const commitDraftAccounts = (): boolean => {
    const nonEmpty = draftRows.filter(
      (r) => r.name.trim().length > 0 || r.balance.trim().length > 0,
    );

    const parsed: Array<{
      existingId?: string;
      name: string;
      currency: Currency;
      balance: number;
    }> = [];

    for (let i = 0; i < nonEmpty.length; i++) {
      const row = nonEmpty[i];
      const name = row.name.trim() || (i === 0 ? 'Main bank' : `Account ${i + 1}`);
      let balance = 0;
      if (row.balance.trim().length > 0) {
        const evaluated = evaluateMathExpression(row.balance);
        if (Number.isNaN(evaluated)) {
          toast.error(`Enter a valid balance for "${name}".`);
          return false;
        }
        balance = evaluated;
      }
      parsed.push({
        existingId: row.existingId,
        name,
        currency: row.currency,
        balance,
      });
    }

    const keptIds = new Set(
      parsed.map((item) => item.existingId).filter((id): id is string => Boolean(id)),
    );

    for (const existing of accounts) {
      if (!keptIds.has(existing.id)) {
        deleteAccount(existing.id);
      }
    }

    for (const item of parsed) {
      if (item.existingId) {
        const prev = accounts.find((a) => a.id === item.existingId);
        if (
          prev &&
          (prev.name !== item.name ||
            prev.currency !== item.currency ||
            prev.balance !== item.balance)
        ) {
          updateAccount({
            ...prev,
            name: item.name,
            currency: item.currency,
            balance: item.balance,
          });
        }
      } else {
        addAccount({
          name: item.name,
          currency: item.currency,
          balance: item.balance,
        });
      }
    }

    return true;
  };

  const goToStep = (next: StepNum) => {
    if (next === step) return;
    if (step === 1 && next > 1) {
      setCurrencyMode('live');
    }
    if (step === 2 && next !== 2) {
      if (!commitDraftAccounts()) return;
    }
    if (next === 2 && step > 2) {
      syncDraftsFromAccounts();
    }
    setStep(next);
  };

  const handleLoadSampleData = () => {
    const cur = baseCurrency;

    addAccount({ name: 'Debit Card', currency: cur, balance: 3250 });
    addAccount({
      name: 'Savings',
      currency: cur === 'EUR' ? 'USD' : 'EUR',
      balance: 1400,
    });
    addAccount({ name: 'Cash', currency: cur, balance: 180 });

    pendingSampleSyncRef.current = true;
    toast.success('Sample accounts added. You can edit or remove them anytime.');
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await restoreFromBackup(text);
      toast.success('Backup restored');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid backup file');
    }
  };

  const handleFinish = () => {
    if (step === 2) {
      commitDraftAccounts();
    }
    setStep(1);
    completeOnboarding();
  };

  return (
    <div
      ref={scrollContainerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Budget Tracker setup"
      className="fixed inset-0 z-50 h-[100dvh] w-screen overflow-y-auto bg-background text-foreground"
    >
      <div className="min-h-[100dvh] flex flex-col max-w-5xl w-full mx-auto px-5 sm:px-8">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 py-5 shrink-0">
          <span className="text-[15px] font-bold tracking-[-0.025em] text-foreground">
            Budget Tracker
          </span>

          {/* Compact 6-Step Progress Pills */}
          <nav
            aria-label="Setup steps"
            className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1"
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
                  aria-label={`Step ${s.num}: ${s.label}`}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isCurrent
                      ? 'bg-[#16181D] text-white'
                      : isDone
                        ? 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]'
                        : 'text-muted-foreground hover:bg-[#F4F3EF] hover:text-foreground',
                  )}
                >
                  <span className="tabular-nums">{s.num}.</span>
                  <span className={cn(!isCurrent && 'hidden sm:inline')}>{s.label}</span>
                </button>
              );
            })}
          </nav>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="order-2 sm:order-3 rounded-full text-muted-foreground hover:text-foreground"
            onClick={() => {
              setStep(1);
              completeOnboarding();
            }}
          >
            Skip
          </Button>
        </header>

        {/* Focused Centered Content */}
        <main className="flex-1 flex flex-col justify-center py-6 sm:py-10">
          <div className="w-full max-w-5xl mx-auto">
            {/* Step 1: Welcome, Goal, Local Privacy & Currency */}
            {step === 1 && (
              <div className="max-w-2xl mx-auto space-y-6">
                <div className="space-y-3">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                    Plan what you can spend, months ahead.
                  </h1>
                  <p className="text-base leading-relaxed text-muted-foreground max-w-[54ch]">
                    Track your cashflow so upcoming bills, repeating income, and big plans stay clear before they hit.
                  </p>
                </div>

                {/* Local-only trust strip */}
                <div className="rounded-2xl bg-[#E6FAF6] px-4 py-3.5 flex items-center gap-3">
                  <ShieldCheck
                    className="h-5 w-5 text-teal-800 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-teal-900">
                    Every number stays locally on this device. No cloud account or bank login.
                  </p>
                </div>

                {/* Main Currency Selector */}
                <div className="rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 space-y-4">
                  <div className="space-y-1">
                    <Label
                      htmlFor="onboard-currency"
                      className="text-base font-semibold text-foreground"
                    >
                      Main currency
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Accounts in other currencies convert automatically into {baseCurrency}.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className="flex flex-wrap gap-2"
                      role="group"
                      aria-label="Popular currencies"
                    >
                      {QUICK_CURRENCIES.map((cur) => {
                        const active = baseCurrency === cur;
                        return (
                          <button
                            key={cur}
                            type="button"
                            onClick={() => handleCurrencyPick(cur)}
                            aria-pressed={active}
                            className={cn(
                              'min-h-10 rounded-full px-4 py-2 text-xs font-semibold font-mono transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              active
                                ? 'bg-[#16181D] text-white'
                                : 'bg-white text-foreground hover:bg-white/80',
                            )}
                          >
                            {cur}
                          </button>
                        );
                      })}
                    </div>

                    <div className="w-full sm:w-56">
                      <Select
                        value={baseCurrency}
                        onValueChange={(v) => handleCurrencyPick(v as Currency)}
                      >
                        <SelectTrigger
                          id="onboard-currency"
                          aria-label="All currencies"
                          className="h-10 rounded-full bg-white border-0 px-4 text-xs font-medium"
                        >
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
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Current Money Across Bank Accounts */}
            {step === 2 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                <div className="lg:col-span-5 space-y-4">
                  <div className="space-y-2.5">
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                      How much money do you have right now?
                    </h1>
                    <p className="text-base leading-relaxed text-muted-foreground max-w-[44ch]">
                      To forecast ahead, we start with what&apos;s in your accounts today.
                      <br />
                      Add as many banks or wallets as you use.
                    </p>
                  </div>

                  {activeDraftCount === 0 && accounts.length === 0 && (
                    <p className="text-sm text-muted-foreground pt-1">
                      Just exploring?{' '}
                      <button
                        type="button"
                        onClick={handleLoadSampleData}
                        className="font-semibold text-foreground underline underline-offset-4 hover:opacity-75 cursor-pointer"
                      >
                        Fill with sample numbers
                      </button>
                    </p>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-4">
                  {/* Editable Account Rows */}
                  <div className="rounded-3xl bg-[#F4F3EF] p-4 sm:p-5 space-y-3">
                    <div className="space-y-2.5">
                      {draftRows.map((row, idx) => {
                        const canClearOrRemove =
                          draftRows.length > 1 ||
                          row.name.trim().length > 0 ||
                          row.balance.trim().length > 0;
                        return (
                          <div
                            key={row.key}
                            className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_92px_140px_36px] gap-2 items-center"
                          >
                            <div>
                              <Label htmlFor={`acc-name-${row.key}`} className="sr-only">
                                Account {idx + 1} name
                              </Label>
                              <Input
                                ref={(el) => {
                                  nameInputRefs.current[row.key] = el;
                                }}
                                id={`acc-name-${row.key}`}
                                autoFocus={idx === 0 && draftRows.length === 1}
                                placeholder={
                                  idx === 0
                                    ? 'Main bank (e.g. Debit Card, Revolut)'
                                    : 'Another account (e.g. Savings, Cash)'
                                }
                                value={row.name}
                                onChange={(e) =>
                                  handleUpdateDraftRow(row.key, { name: e.target.value })
                                }
                                className="h-11 rounded-xl bg-white border-0 px-3.5 text-sm"
                              />
                            </div>

                            <div>
                              <Label htmlFor={`acc-cur-${row.key}`} className="sr-only">
                                Account {idx + 1} currency
                              </Label>
                              <Select
                                value={row.currency}
                                onValueChange={(v) =>
                                  handleUpdateDraftRow(row.key, {
                                    currency: v as Currency,
                                  })
                                }
                              >
                                <SelectTrigger
                                  id={`acc-cur-${row.key}`}
                                  className="h-11 rounded-xl bg-white border-0 font-mono text-xs font-semibold"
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

                            <div>
                              <Label htmlFor={`acc-bal-${row.key}`} className="sr-only">
                                Account {idx + 1} balance
                              </Label>
                              <MathInput
                                id={`acc-bal-${row.key}`}
                                value={row.balance}
                                onValueChange={(val) =>
                                  handleUpdateDraftRow(row.key, { balance: val })
                                }
                                placeholder="0.00"
                                inputMode="decimal"
                                className="h-11 rounded-xl bg-white border-0 px-3.5 text-sm font-semibold tabular-nums text-right"
                              />
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={!canClearOrRemove}
                                onClick={() => handleRemoveDraftRow(row.key)}
                                aria-label={`Remove account ${idx + 1}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-white hover:text-foreground disabled:opacity-0 disabled:pointer-events-none transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleAddDraftRow}
                      className="w-full h-11 rounded-full bg-white hover:bg-white/85 text-foreground text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 active:scale-[0.99] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add another account</span>
                    </button>
                  </div>

                  {/* Live Total Cash Readout — below account rows */}
                  <div className="rounded-3xl bg-[#D8EEFC] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <span className="block text-sm font-semibold text-foreground/75">
                        Total right now
                      </span>
                      <span className="block text-2xl sm:text-3xl font-bold tabular-nums tracking-[-0.03em] leading-none text-foreground">
                        {formatCurrency(liveDraftTotal, baseCurrency)}
                      </span>
                    </div>
                    <span className="rounded-full bg-white/85 px-3 py-1 text-sm font-medium text-foreground/75 tabular-nums shrink-0">
                      {activeDraftCount === 0
                        ? 'Add a balance above'
                        : `${activeDraftCount} ${activeDraftCount === 1 ? 'account' : 'accounts'}`}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: Upcoming & Repeating Plans */}
            {step === 3 && (
              <div className="w-full lg:w-[min(1140px,calc(100vw-4rem))] lg:relative lg:left-1/2 lg:-translate-x-1/2 grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-8 lg:gap-10 items-center">
                <div className="space-y-2.5">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                    Plan what&apos;s coming up.
                  </h1>
                  <p className="text-base leading-relaxed text-muted-foreground max-w-[44ch]">
                    Add one-off bills and repeating income or rent.
                    <br />
                    Your future balance updates automatically.
                  </p>
                </div>

                <div className="min-w-0">
                  <UpcomingPlanPreview
                    baseCurrency={baseCurrency}
                    startingCash={effectiveStartingCash}
                    hasRealAccounts={hasRealCash}
                  />
                </div>
              </div>
            )}

            {/* Step 4: Projects Preview */}
            {step === 4 && (
              <div className="w-full lg:w-[min(1140px,calc(100vw-4rem))] lg:relative lg:left-1/2 lg:-translate-x-1/2 grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-8 lg:gap-10 items-center">
                <div className="space-y-2.5">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                    Plan how much a project will cost you.
                  </h1>
                  <p className="text-base leading-relaxed text-muted-foreground max-w-[44ch]">
                    Keep trips, moves, or big budgets together.
                    <br />
                    Paying a planned item lowers today&apos;s wallet while next month holds steady.
                  </p>
                </div>

                <div className="min-w-0">
                  <ProjectsPreview
                    baseCurrency={baseCurrency}
                    startingCash={effectiveStartingCash}
                    hasRealAccounts={hasRealCash}
                  />
                </div>
              </div>
            )}

            {/* Step 5: Phone Companion Sync & QR Pairing */}
            {step === 5 && (
              <div className="w-full lg:w-[min(1140px,calc(100vw-4rem))] lg:relative lg:left-1/2 lg:-translate-x-1/2 grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-8 lg:gap-10 items-center">
                <div className="space-y-2.5">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                    Plan on desktop, track from your phone.
                  </h1>
                  <p className="text-base leading-relaxed text-muted-foreground max-w-[38ch]">
                    Pair the phone app once to log receipts, card taps, and voice notes on the go.
                  </p>
                </div>

                <div className="min-w-0">
                  <PhoneAutomationsStep
                    sync={sync}
                    phoneSyncState={phoneSyncState}
                    connectedPhones={connectedPhones}
                  />
                </div>
              </div>
            )}

            {/* Step 6: Auto-Match & Review */}
            {step === 6 && (
              <div className="w-full lg:w-[min(1140px,calc(100vw-4rem))] lg:relative lg:left-1/2 lg:-translate-x-1/2 grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] gap-8 lg:gap-10 items-center">
                <div className="space-y-2.5">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-[1.1] text-balance text-foreground">
                    Tracked and matched automatically.
                  </h1>
                  <p className="text-base leading-relaxed text-muted-foreground max-w-[44ch]">
                    Transactions are categorized and
                    <br />
                    matched to your plans.
                    <br />
                    Just review a few every now and then.
                  </p>
                </div>

                <div className="min-w-0">
                  <ReviewMatchPreview baseCurrency={baseCurrency} />
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Bottom Action Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-3 py-5 border-t border-border/45 shrink-0">
          <div>
            {step === 1 ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted-foreground hover:bg-[#F4F3EF] hover:text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restore backup (.json)</span>
                </button>
              </>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-full gap-1.5 px-4"
                onClick={() => goToStep((step - 1) as StepNum)}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {step === 5 && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="h-11 rounded-full px-5"
                onClick={() => goToStep(6)}
              >
                No pairing
              </Button>
            )}
            {step < 6 ? (
              <Button
                type="button"
                size="lg"
                className="h-11 rounded-full gap-2 px-6"
                onClick={() => goToStep((step + 1) as StepNum)}
              >
                <span>
                  {step === 2 && activeDraftCount === 0
                    ? 'Skip for now'
                    : 'Continue'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                className="h-11 rounded-full gap-2 px-6"
                onClick={handleFinish}
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
