import { useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderOpen,
  Pencil,
  QrCode,
  Repeat,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Currency } from '@/lib/types';
import { formatCurrency } from '@/lib/currency-service';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import {
  buildCapturePairingUrl,
  getCompanionBaseUrl,
  getOrCreateDesktopPairing,
  isLocalhostOrigin,
  type PairingConfig,
  type SyncConnectionState,
} from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import {
  readSetupOsSelection,
  writeSetupOsSelection,
  type DesktopOs,
  type PhoneOs,
  type SetupOsSelection,
} from '@/lib/phoneSetupChecklist';
import { cn } from '@/lib/utils';
import {
  getProjectedTone,
  PROJECTED_TONE_STYLES,
  useProjectedColorMode,
} from '@/lib/projected-color';

/* ─── Helpers ─────────────────────────────────────────────────────── */

function formatOffsetShortDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function formatWholeCurrency(amount: number, currency: Currency): string {
  return formatCurrency(amount, currency).replace(/([.,])00\b/, '');
}

/* ─── Step 3: Upcoming & Repeating Plans Preview ──────────────────── */

interface UpcomingPlanPreviewProps {
  baseCurrency: Currency;
  startingCash: number;
  hasRealAccounts: boolean;
}

const PREVIEW_HORIZONS = [1, 3, 6] as const;

type PlanItemId = 'salary' | 'rent' | 'bill';

export function UpcomingPlanPreview({
  baseCurrency,
  startingCash,
  hasRealAccounts,
}: UpcomingPlanPreviewProps) {
  // Start on 1 mo so the newcomer sees the red dip immediately and watches 3 mo / 6 mo recover
  const [months, setMonths] = useState<(typeof PREVIEW_HORIZONS)[number]>(1);
  const [visible, setVisible] = useState<Record<PlanItemId, boolean>>({
    salary: true,
    rent: true,
    bill: true,
  });

  const baseline = hasRealAccounts ? startingCash : 1200;
  const monthlySalary = 3800;
  const monthlyRent = 1400;
  const monthlyNet = monthlySalary - monthlyRent; // +2,400 / mo

  // Size the one-off upcoming bill so 1 mo dips negative (red) while 3 mo & 6 mo recover positive (green)
  const oneOffBill =
    baseline > 0
      ? Math.max(3900, Math.ceil((baseline + monthlyNet + 300) / 100) * 100)
      : 2700;

  const upcomingDateLabel = formatOffsetShortDate(12);

  const items: Array<{
    id: PlanItemId;
    title: string;
    scheduleText: string;
    amount: number;
    kind: 'income' | 'expense';
    recurring: boolean;
  }> = [
      {
        id: 'salary',
        title: 'Monthly salary',
        scheduleText: 'Every month · 25th',
        amount: monthlySalary,
        kind: 'income',
        recurring: true,
      },
      {
        id: 'rent',
        title: 'Monthly rent',
        scheduleText: 'Every month · 1st',
        amount: monthlyRent,
        kind: 'expense',
        recurring: true,
      },
      {
        id: 'bill',
        title: 'Car & tax bill',
        scheduleText: `Due ${upcomingDateLabel} · one-off`,
        amount: oneOffBill,
        kind: 'expense',
        recurring: false,
      },
    ];

  const netChange = items.reduce((sum, item) => {
    if (!visible[item.id]) return sum;
    const total = item.recurring ? item.amount * months : item.amount;
    return item.kind === 'income' ? sum + total : sum - total;
  }, 0);

  const [projectedColorMode] = useProjectedColorMode();
  const projected = baseline + netChange;
  const isPositive = projected >= 0;
  const projectedTone = getProjectedTone(baseline, projected, projectedColorMode);
  const projectedStyle = PROJECTED_TONE_STYLES[projectedTone];

  const toggleVisible = (id: PlanItemId) => {
    setVisible((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 space-y-5">
      {/* Header + Horizon Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-sm font-medium text-foreground/75 space-y-0.5 min-w-0">
          <p>
            {months === 1
              ? isPositive
                ? 'Looking comfortable over the next month.'
                : 'Tight next month—switch to 3 mo to see it recover.'
              : months === 3
                ? isPositive
                  ? 'By 3 months, repeating income absorbs the one-off bill.'
                  : 'Still tight at 3 months—try switching to 6 mo.'
                : isPositive
                  ? 'At 6 months, you can see how your savings build over time.'
                  : 'Still negative at 6 months—hide an item to test adjustments.'}
          </p>
          <p>Tap the eye icon on any row to hide or include it in your forecast.</p>
        </div>
        <div
          role="group"
          aria-label="Preview forecast length"
          className="inline-flex w-[216px] items-center justify-between rounded-full bg-white p-1 shrink-0"
        >
          {PREVIEW_HORIZONS.map((m) => {
            const active = months === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => setMonths(m)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums whitespace-nowrap transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-[#16181D] text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {active ? `${m} ${m === 1 ? 'month' : 'months'}` : `${m} mo`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Now -> Projected Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#D8EEFC] px-4 py-3.5 space-y-1">
          <span className="block text-sm font-medium text-foreground/75">Current cash</span>
          <span className="block text-2xl font-bold tabular-nums tracking-[-0.025em] text-foreground">
            {formatCurrency(baseline, baseCurrency)}
          </span>
        </div>

        <div
          className={cn(
            'rounded-2xl px-4 py-3.5 space-y-1 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            projectedStyle.softBgClass,
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground/75">
              Available cash in {months} {months === 1 ? 'month' : 'months'}
            </span>
            <span
              className={cn(
                'rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                netChange >= 0 ? 'text-emerald-800' : 'text-rose-800',
              )}
            >
              {netChange >= 0 ? '+' : ''}
              {formatWholeCurrency(netChange, baseCurrency)}
            </span>
          </div>
          <span
            className={cn(
              'block text-2xl font-bold tabular-nums tracking-[-0.025em]',
              projectedStyle.amountTextClass,
            )}
          >
            {formatCurrency(projected, baseCurrency)}
          </span>
        </div>
      </div>

      {/* Interactive Planned Items using the platform's Eye / Repeat / Date language */}
      <div className="space-y-2">
        {items.map((item) => {
          const isIncluded = visible[item.id];
          const totalForWindow = item.recurring ? item.amount * months : item.amount;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isIncluded}
              aria-label={`${isIncluded ? 'Hide' : 'Show'} ${item.title} in forecast`}
              onClick={() => toggleVisible(item.id)}
              className={cn(
                'w-full flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left transition-[opacity,background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99] motion-reduce:transition-none cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !isIncluded && 'opacity-55',
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-150',
                    isIncluded
                      ? 'bg-[#F4F3EF] text-foreground'
                      : 'bg-[#F4F3EF]/70 text-muted-foreground',
                  )}
                >
                  {isIncluded ? (
                    <Eye className="h-4 w-4" />
                  ) : (
                    <EyeOff className="h-4 w-4" />
                  )}
                </span>

                <div className="min-w-0 space-y-0.5">
                  <span
                    className={cn(
                      'block text-[15px] font-semibold text-foreground truncate',
                      !isIncluded && 'line-through',
                    )}
                  >
                    {item.title}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground/75 tabular-nums">
                    {item.recurring ? (
                      <Repeat
                        className="h-3.5 w-3.5 text-sky-800 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Calendar
                        className="h-3.5 w-3.5 text-rose-800 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {item.scheduleText}
                      {item.recurring && months > 1 ? ` · ${months}×` : ''}
                    </span>
                  </span>
                </div>
              </div>

              <span
                className={cn(
                  'text-[15px] font-bold tabular-nums shrink-0',
                  item.kind === 'income' ? 'text-emerald-800' : 'text-foreground',
                )}
              >
                {item.kind === 'income' ? '+' : '-'}
                {formatWholeCurrency(totalForWindow, baseCurrency)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Step 4: Projects Preview ────────────────────────────────────── */

interface ProjectsPreviewProps {
  baseCurrency: Currency;
  startingCash: number;
  hasRealAccounts: boolean;
}

interface StandaloneProjectItem {
  id: 'flights' | 'hotel';
  label: string;
  amount: number;
  paid: boolean;
  hidden: boolean;
}

interface FoodEstimateExpense {
  id: 'lunch' | 'dinner';
  label: string;
  amount: number;
  paid: boolean;
  hidden: boolean;
}

const FOOD_ESTIMATE_BUDGET = 400;

export function ProjectsPreview({
  baseCurrency,
  startingCash,
  hasRealAccounts,
}: ProjectsPreviewProps) {
  const [items, setItems] = useState<StandaloneProjectItem[]>([
    { id: 'flights', label: 'Flights', amount: 450, paid: true, hidden: false },
    { id: 'hotel', label: 'Hotel', amount: 600, paid: false, hidden: false },
  ]);
  const [foodHidden, setFoodHidden] = useState(false);
  const [foodItems, setFoodItems] = useState<FoodEstimateExpense[]>([
    { id: 'lunch', label: 'Airport lunch', amount: 45, paid: true, hidden: false },
    { id: 'dinner', label: 'Dinner out', amount: 90, paid: true, hidden: false },
  ]);

  const initialBaseline = hasRealAccounts ? startingCash : 3250;
  // Mirrors real useProjection.ts:
  // accountBalances is the bank balance before unlinked paid project items;
  // initially Flights (450) + Airport lunch (45) + Dinner out (90) = 585 are already paid.
  const initialPaidTotal = 450 + 45 + 90;
  const accountBalances = initialBaseline + initialPaidTotal;

  // Paid & visible project items reduce Current cash (hiding an estimate also hides its sub-items)
  const standalonePaid = items.reduce(
    (sum, item) => (!item.hidden && item.paid ? sum + item.amount : sum),
    0,
  );
  const foodPaid = foodHidden
    ? 0
    : foodItems.reduce(
      (sum, exp) => (!exp.hidden && exp.paid ? sum + exp.amount : sum),
      0,
    );
  const currentPaidTotal = standalonePaid + foodPaid;
  const currentCash = accountBalances - currentPaidTotal;

  // Unpaid & visible direct items (standalone + unpaid estimate sub-items)
  const unpaidStandalone = items.reduce(
    (sum, item) => (!item.hidden && !item.paid ? sum + item.amount : sum),
    0,
  );
  const unpaidFoodItems = foodHidden
    ? 0
    : foodItems.reduce(
      (sum, exp) => (!exp.hidden && !exp.paid ? sum + exp.amount : sum),
      0,
    );

  // Active sub-items (both paid and unpaid) consume the estimate budget; remaining is max(0, budget - used)
  const visibleFoodUsed = foodHidden
    ? 0
    : foodItems.reduce((sum, exp) => (!exp.hidden ? sum + exp.amount : sum), 0);
  const foodRemainingForForecast = foodHidden
    ? 0
    : Math.max(0, FOOD_ESTIMATE_BUDGET - visibleFoodUsed);

  const [projectedColorMode] = useProjectedColorMode();
  const remainingPlanned = unpaidStandalone + unpaidFoodItems + foodRemainingForForecast;
  const projectedCash = currentCash - remainingPlanned;
  const projectedTone = getProjectedTone(currentCash, projectedCash, projectedColorMode);
  const projectedStyle = PROJECTED_TONE_STYLES[projectedTone];

  const activeBudgetParts: number[] = [
    ...items.filter((item) => !item.hidden).map((item) => item.amount),
    ...(!foodHidden ? [Math.max(FOOD_ESTIMATE_BUDGET, visibleFoodUsed)] : []),
  ];
  const activeTotalBudget = activeBudgetParts.reduce((sum, amt) => sum + amt, 0);
  const foodPct = Math.min(100, Math.round((visibleFoodUsed / FOOD_ESTIMATE_BUDGET) * 100));

  const toggleStandalonePaid = (id: 'flights' | 'hotel') => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, paid: !item.paid } : item)),
    );
  };

  const toggleStandaloneHidden = (id: 'flights' | 'hotel') => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, hidden: !item.hidden } : item)),
    );
  };

  const toggleFoodPaid = (id: 'lunch' | 'dinner') => {
    setFoodItems((prev) =>
      prev.map((exp) => (exp.id === id ? { ...exp, paid: !exp.paid } : exp)),
    );
  };

  const toggleFoodHidden = (id: 'lunch' | 'dinner') => {
    setFoodItems((prev) =>
      prev.map((exp) => (exp.id === id ? { ...exp, hidden: !exp.hidden } : exp)),
    );
  };

  return (
    <div className="space-y-4">
      {/* Current Cash vs Future Cash */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-3xl bg-[#D8EEFC] px-5 py-4 space-y-1">
          <span className="block text-sm font-semibold text-foreground/75">
            Today, your wallet has
          </span>
          <span className="block text-2xl font-bold tabular-nums tracking-[-0.025em] text-foreground">
            {formatCurrency(currentCash, baseCurrency)}
          </span>
          <span className="flex items-center gap-1.5 text-xs sm:text-[13px] text-foreground/75 whitespace-nowrap">
            <span>Changes when ticked Paid</span>
            <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-700 text-white">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border-2 border-violet-700/45 bg-white" />
            </span>
          </span>
        </div>

        <div
          className={cn(
            'rounded-3xl px-5 py-4 space-y-1 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            projectedStyle.softBgClass,
          )}
        >
          <span className="block text-sm font-semibold text-foreground/75">
            Next month, your wallet will have
          </span>
          <span
            className={cn(
              'block text-2xl font-bold tabular-nums tracking-[-0.025em]',
              projectedStyle.amountTextClass,
            )}
          >
            {formatCurrency(projectedCash, baseCurrency)}
          </span>
          <span className="flex items-center gap-1.5 text-xs sm:text-[13px] text-foreground/75 whitespace-nowrap">
            <span>Changes when hidden</span>
            <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white/85 text-foreground">
                <Eye className="h-2.5 w-2.5" />
              </span>
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white/65 text-muted-foreground">
                <EyeOff className="h-2.5 w-2.5" />
              </span>
            </span>
          </span>
        </div>
      </div>

      {/* Project Sheet (no main budget bar — only the Food estimate carries a progress bar) */}
      <div className="rounded-3xl bg-[#F3EEFF] p-5 sm:p-6 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-foreground">
              Summer Trip
            </h2>
            <p className="text-sm font-medium text-foreground/75 tabular-nums">
              {formatCurrency(currentPaidTotal, baseCurrency)} paid
            </p>
          </div>
          <div className="flex flex-wrap items-baseline justify-end gap-x-1.5 text-right shrink-0">
            {activeBudgetParts.length > 1 && (
              <span className="text-sm font-medium tabular-nums text-foreground/65">
                {activeBudgetParts.join(' + ')} =
              </span>
            )}
            <span className="text-lg font-bold tabular-nums text-foreground">
              {formatCurrency(activeTotalBudget, baseCurrency)}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {/* Standalone Items — Eye + Check next to each other on every row */}
          {items.map((item) => (
            <div
              key={item.id}
              className={cn(
                'flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 transition-opacity duration-150',
                item.hidden && 'opacity-55',
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-pressed={item.hidden}
                    aria-label={`${item.hidden ? 'Show' : 'Hide'} ${item.label} in future projection`}
                    title={item.hidden ? 'Include in future projection' : 'Hide from future projection'}
                    onClick={() => toggleStandaloneHidden(item.id)}
                    className={cn(
                      'inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      item.hidden
                        ? 'bg-[#F4F3EF] text-muted-foreground hover:text-foreground'
                        : 'bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4]',
                    )}
                  >
                    {item.hidden ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    aria-pressed={item.paid}
                    aria-label={`Mark ${item.label} as ${item.paid ? 'planned' : 'paid'}`}
                    title={item.paid ? 'Paid (click to mark planned)' : 'Planned (click to mark paid)'}
                    onClick={() => toggleStandalonePaid(item.id)}
                    className={cn(
                      'inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      item.paid
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'border-2 border-violet-700/40 bg-white text-transparent hover:border-violet-700',
                    )}
                  >
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </button>
                </div>

                <span
                  className={cn(
                    'text-[15px] font-medium text-foreground truncate',
                    item.hidden && 'line-through',
                  )}
                >
                  {item.label}
                </span>

                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-xs font-semibold shrink-0',
                    item.hidden
                      ? 'bg-[#F4F3EF] text-muted-foreground'
                      : item.paid
                        ? 'bg-[#E7F8F0] text-emerald-800'
                        : 'bg-[#F3EEFF] text-violet-800',
                  )}
                >
                  {item.hidden ? 'Hidden' : item.paid ? 'Paid' : 'Planned'}
                </span>
              </div>

              <span className="text-[15px] font-semibold tabular-nums text-foreground shrink-0">
                {formatCurrency(item.amount, baseCurrency)}
              </span>
            </div>
          ))}

          {/* Budget Estimate with 2 Interactive Sub-Transactions (Eye + Check next to each other) */}
          <div
            className={cn(
              'rounded-2xl bg-white px-4 py-3.5 space-y-3 transition-opacity duration-150',
              foodHidden && 'opacity-60',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-pressed={foodHidden}
                  aria-label={`${foodHidden ? 'Show' : 'Hide'} Food estimate in future projection`}
                  title={foodHidden ? 'Include Food estimate in future projection' : 'Hide Food estimate from future projection'}
                  onClick={() => setFoodHidden((prev) => !prev)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F3EF] text-foreground hover:bg-[#ECEAE4] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {foodHidden ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
                <span
                  className={cn(
                    'text-[15px] font-semibold text-foreground',
                    foodHidden && 'line-through',
                  )}
                >
                  Food
                </span>
                <span className="rounded-full bg-[#E8F4FD] px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                  Estimate
                </span>
              </div>
              <span className="text-[15px] font-semibold tabular-nums text-foreground">
                {formatCurrency(visibleFoodUsed, baseCurrency)}{' '}
                <span className="text-muted-foreground font-medium">
                  / {formatCurrency(FOOD_ESTIMATE_BUDGET, baseCurrency)}
                </span>
              </span>
            </div>

            <div className="h-2 rounded-full bg-[#F4F3EF] overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full bg-sky-700 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ width: `${foodPct}%` }}
              />
            </div>

            <div className="space-y-1.5">
              {foodItems.map((exp) => {
                const isEffectivelyHidden = foodHidden || exp.hidden;
                return (
                  <div
                    key={exp.id}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl bg-[#F4F3EF]/75 px-3 py-2 transition-opacity duration-150',
                      isEffectivelyHidden && 'opacity-50',
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-pressed={isEffectivelyHidden}
                          aria-label={`${isEffectivelyHidden ? 'Show' : 'Hide'} ${exp.label} inside Food estimate`}
                          title={isEffectivelyHidden ? 'Show inside Food estimate' : 'Hide from Food estimate'}
                          onClick={() => toggleFoodHidden(exp.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-foreground hover:bg-white/80 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isEffectivelyHidden ? (
                            <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          aria-pressed={exp.paid}
                          aria-label={`Mark ${exp.label} as ${exp.paid ? 'planned' : 'paid'}`}
                          title={exp.paid ? 'Paid (click to mark planned)' : 'Planned (click to mark paid)'}
                          onClick={() => toggleFoodPaid(exp.id)}
                          className={cn(
                            'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            exp.paid
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'border-2 border-sky-700/40 bg-white text-transparent hover:border-sky-700',
                          )}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        </button>
                      </div>

                      <span
                        className={cn(
                          'text-sm font-medium text-foreground truncate',
                          isEffectivelyHidden && 'line-through',
                        )}
                      >
                        {exp.label}
                      </span>

                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-semibold shrink-0',
                          isEffectivelyHidden
                            ? 'bg-white text-muted-foreground'
                            : exp.paid
                              ? 'bg-[#E7F8F0] text-emerald-800'
                              : 'bg-[#E8F4FD] text-sky-800',
                        )}
                      >
                        {isEffectivelyHidden ? 'Hidden' : exp.paid ? 'Paid' : 'Planned'}
                      </span>
                    </div>

                    <span className="text-sm font-semibold tabular-nums text-foreground shrink-0">
                      {formatCurrency(exp.amount, baseCurrency)}
                    </span>
                  </div>
                );
              })}

              <p className="pt-1 text-sm text-muted-foreground tabular-nums">
                {foodHidden
                  ? "Food estimate hidden from next month's wallet."
                  : `${formatCurrency(foodRemainingForForecast, baseCurrency)} still left inside the Food estimate.`}
              </p>
            </div>
          </div>
        </div>

        <div className="text-sm font-medium text-foreground/75 space-y-0.5">
          <p>Paid updates today&apos;s wallet while next month stays steady. Eye hides an item from next month&apos;s wallet.</p>
          <p>Tap any check or eye icon above to try both.</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Step 5: Simplified Phone Automations + Folder + QR Code ─────── */

interface PhoneAutomationsStepProps {
  sync: SyncCoordinatorState;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
}

export function PhoneAutomationsStep({
  sync,
  phoneSyncState,
  connectedPhones,
}: PhoneAutomationsStepProps) {
  const [osSelection, setOsSelection] = useState<SetupOsSelection>(() => readSetupOsSelection());
  const [pairing] = useState<PairingConfig>(() => getOrCreateDesktopPairing());
  const [companionBaseUrl, setCompanionBaseUrl] = useState<string>(() => getCompanionBaseUrl());
  const [qrSvg, setQrSvg] = useState<string>('');

  const runningOnLocalhost = isLocalhostOrigin();

  useEffect(() => {
    if (!runningOnLocalhost) return;
    let active = true;
    void fetch('/__lan-url')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { url?: string | null } | null) => {
        if (!active || !data?.url) return;
        setCompanionBaseUrl((prev) => (isLocalhostOrigin(prev) ? data.url! : prev));
      })
      .catch(() => {
        // Static build without LAN middleware
      });
    return () => {
      active = false;
    };
  }, [runningOnLocalhost]);

  const pairingUrl = buildCapturePairingUrl(companionBaseUrl, pairing);

  useEffect(() => {
    let active = true;
    void QRCode.toString(pairingUrl, {
      type: 'svg',
      margin: 1,
      width: 156,
      color: { dark: '#16181D', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  const updatePhone = (phone: PhoneOs) => {
    const next: SetupOsSelection = { ...osSelection, phone };
    setOsSelection(next);
    writeSetupOsSelection(next);
  };

  const updateDesktop = (desktop: DesktopOs) => {
    const next: SetupOsSelection = { ...osSelection, desktop };
    setOsSelection(next);
    writeSetupOsSelection(next);
  };

  const isIos = osSelection.phone === 'ios';
  const isMac = osSelection.desktop === 'mac';

  const folderHeading = isIos
    ? '1. Create an iCloud folder to sync with your phone'
    : isMac
      ? '1. Create a Drive or Syncthing folder to sync with your phone'
      : '1. Create a Drive or OneDrive folder to sync with your phone';

  const jointHGradId = useId();
  const jointVGradId = useId();

  return (
    <div className="space-y-4">
      {/* Device / OS Pickers */}
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Choose your phone"
          className="inline-flex items-center rounded-full bg-[#F4F3EF] p-1"
        >
          {(
            [
              { value: 'ios', label: 'iPhone' },
              { value: 'android', label: 'Android' },
            ] as const
          ).map((opt) => {
            const active = osSelection.phone === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => updatePhone(opt.value)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-sm font-semibold transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-[#16181D] text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Choose your computer"
          className="inline-flex items-center rounded-full bg-[#F4F3EF] p-1"
        >
          {(
            [
              { value: 'mac', label: 'Mac' },
              { value: 'win', label: 'Windows' },
            ] as const
          ).map((opt) => {
            const active = osSelection.desktop === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => updateDesktop(opt.value)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-sm font-semibold transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-[#16181D] text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Step Simple Setup + Concave Gradient Joint + Live QR Code */}
      <div className="flex flex-col md:flex-row items-stretch">
        <div className="md:flex-1 min-w-0 rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          {/* Step 1: Folder (no subtitle) */}
          <div className="space-y-3">
            <p className="text-base font-semibold leading-snug text-foreground">
              {folderHeading}
            </p>

            {sync.vaultSupported ? (
              sync.vaultStatus === 'connected' ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#E7F8F0] px-4 py-2 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-mono">{sync.vaultFolderName}/</span>
                  <span>connected</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void (sync.vaultStatus === 'needs_permission'
                      ? sync.reconnectVault()
                      : sync.connectVault())
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white hover:bg-white/85 px-4 text-sm font-semibold text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {sync.vaultStatus === 'needs_permission'
                      ? `Reconnect ${sync.vaultFolderName ?? 'folder'}`
                      : isIos
                        ? 'Create iCloud folder'
                        : 'Choose synced folder'}
                  </span>
                </button>
              )
            ) : (
              <p className="text-sm text-muted-foreground">
                Open in Chrome or Edge on desktop to link the folder in one click.
              </p>
            )}
          </div>

          {/* Step 2: What the QR Code Unlocks */}
          <div className="border-t border-border/55 pt-4 space-y-3">
            <p className="text-base font-semibold leading-snug text-foreground">
              {isIos
                ? '2. Scan the QR for 3 Apple Shortcuts'
                : '2. Scan the QR for 3 Android automations'}
            </p>
            <ul className="list-disc pl-5 space-y-2 text-[15px] leading-snug text-foreground/85 marker:text-foreground/45">
              {isIos ? (
                <>
                  <li>
                    <strong className="font-semibold text-foreground">Apple Pay</strong> — auto-logs every card tap
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">On-screen scan</strong> — reads emails, websites &amp; receipts
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Voice</strong> — log expenses by speaking to Siri
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <strong className="font-semibold text-foreground">Wallet &amp; banks</strong> — auto-logs payment alerts via MacroDroid
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Screen &amp; emails</strong> — reads emails, websites &amp; receipts
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Share sheet</strong> — share any receipt photo or PDF
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Step 3: Point Shortcuts to Folder */}
          <div className="border-t border-border/55 pt-4">
            <p className="text-base font-semibold leading-snug text-foreground">
              {isIos
                ? '3. Point the shortcuts to your newly created BudgetTracker folder'
                : '3. Point the automations to your newly created BudgetTracker folder'}
            </p>
          </div>
        </div>

        {/* Concave Gradient Joint (Horizontal on md+, Vertical on mobile) */}
        <div
          className="relative z-10 -mx-px hidden md:flex w-[26px] shrink-0 items-center justify-center select-none"
          aria-hidden="true"
        >
          <svg
            width="26"
            height="272"
            viewBox="0 0 26 272"
            fill="none"
            className="block shrink-0"
          >
            <defs>
              <linearGradient id={jointHGradId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#F4F3EF" />
                <stop offset="100%" stopColor="#E8F4FD" />
              </linearGradient>
            </defs>
            <path
              d="M 0 0 H 1 C 1 12.5, 3.5 16, 13 16 C 22.5 16, 25 12.5, 25 0 H 26 V 272 H 25 C 25 259.5, 22.5 256, 13 256 C 3.5 256, 1 259.5, 1 272 H 0 Z"
              fill={`url(#${jointHGradId})`}
            />
          </svg>
        </div>

        <div
          className="relative z-10 -my-px flex md:hidden h-[24px] w-full items-center justify-center select-none"
          aria-hidden="true"
        >
          <svg
            width="272"
            height="24"
            viewBox="0 0 272 24"
            fill="none"
            className="block shrink-0"
          >
            <defs>
              <linearGradient id={jointVGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F4F3EF" />
                <stop offset="100%" stopColor="#E8F4FD" />
              </linearGradient>
            </defs>
            <path
              d="M 0 0 V 1 C 12.5 1, 16 3.5, 16 12 C 16 20.5, 12.5 23, 0 23 V 24 H 272 V 23 C 259.5 23, 256 20.5, 256 12 C 256 3.5, 259.5 1, 272 1 V 0 Z"
              fill={`url(#${jointVGradId})`}
            />
          </svg>
        </div>

        {/* Live QR Code */}
        <div className="md:w-[300px] md:shrink-0 min-w-0 rounded-3xl bg-[#E8F4FD] p-5 flex flex-col items-center justify-between gap-4 text-center">
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground whitespace-nowrap">
              <Smartphone className="h-4 w-4 text-sky-800 shrink-0" aria-hidden="true" />
              Phone companion
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold shrink-0',
                connectedPhones > 0
                  ? 'bg-[#E7F8F0] text-emerald-800'
                  : phoneSyncState === 'listening'
                    ? 'bg-white/85 text-sky-800'
                    : 'bg-white/75 text-foreground/75',
              )}
            >
              {connectedPhones > 0 ? (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  <span>Live</span>
                </>
              ) : phoneSyncState === 'listening' ? (
                <>
                  <QrCode className="h-3 w-3" aria-hidden="true" />
                  <span>Ready</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  <span>Offline</span>
                </>
              )}
            </span>
          </div>

          <div className="rounded-2xl bg-white p-3">
            {qrSvg ? (
              <div
                className="leading-none"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
                aria-label="Phone setup and companion QR code"
              />
            ) : (
              <div className="h-[156px] w-[156px] flex items-center justify-center text-sm text-muted-foreground">
                Loading QR…
              </div>
            )}
          </div>

          <p className="text-sm leading-snug text-foreground/75 text-balance">
            Scan me to download the shortcuts and pair your phone to this tracker
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Step 6: Auto-Match & 4-State Review Preview ─────────────────── */

interface ReviewMatchPreviewProps {
  baseCurrency: Currency;
}

export function ReviewMatchPreview({ baseCurrency }: ReviewMatchPreviewProps) {
  const [matchedPlan, setMatchedPlan] = useState(false);
  const [confirmedProject, setConfirmedProject] = useState(false);

  // Siri row mirrors the real NeedsReviewRow inline editing for unclear title & amount
  const [voiceTitle, setVoiceTitle] = useState('lunch 14');
  const [editingVoiceName, setEditingVoiceName] = useState(false);
  const [voiceAmount, setVoiceAmount] = useState('14.00');
  const [voiceSaved, setVoiceSaved] = useState(false);

  const isVoiceEdited =
    voiceTitle.trim() !== 'lunch 14' || voiceAmount.trim() !== '14.00';

  const parsedVoiceAmount = Number.parseFloat(voiceAmount.replace(',', '.'));
  const displayVoiceAmount =
    Number.isFinite(parsedVoiceAmount) && parsedVoiceAmount > 0
      ? parsedVoiceAmount
      : 14;

  const handleVoiceConfirm = () => {
    if (!voiceTitle.trim()) setVoiceTitle('Lunch');
    const parsed = Number.parseFloat(voiceAmount.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      setVoiceAmount(parsed.toFixed(2));
    } else {
      setVoiceAmount('14.00');
    }
    setVoiceSaved((prev) => !prev);
  };

  const allDone = matchedPlan && confirmedProject && voiceSaved;

  return (
    <div className="rounded-3xl bg-[#F4F3EF] p-4 sm:p-5">
      {/* 1. Fully Automatic — Tracked from phone, no review needed */}
      <div className="rounded-2xl bg-[#E7F8F0]/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold text-foreground">Supermarket</span>
          </div>
          <div className="text-sm text-foreground/75 leading-snug space-y-0.5">
            <p>Tracked from your phone and categorized automatically.</p>
            <p className="font-medium text-emerald-800">No review needed.</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-foreground/80">
            <CategoryIcon name="Groceries" className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>Groceries</span>
          </span>
          <span className="text-[15px] font-bold tabular-nums text-foreground whitespace-nowrap">
            −{formatCurrency(34.5, baseCurrency)}
          </span>
        </div>
      </div>

      <div className="my-4 h-px bg-foreground/15" role="separator" />

      <div className="space-y-2.5">
      {/* 2. Needs a Match — Recurring expense with highlighted target */}
      <div
        className={cn(
          'rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          matchedPlan ? 'bg-[#E7F8F0]' : 'bg-white',
        )}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold text-foreground">Rent transfer</span>
          </div>
          <div
            className={cn(
              'text-sm font-medium leading-snug space-y-1',
              matchedPlan ? 'text-emerald-800' : 'text-sky-900',
            )}
          >
            <p className="flex flex-wrap items-center gap-1.5">
              <span>{matchedPlan ? 'Matched to' : 'Matches'}</span>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                  matchedPlan
                    ? 'bg-white/90 text-emerald-800'
                    : 'bg-[#E8F4FD] text-sky-900',
                )}
              >
                <Repeat className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Monthly rent · every month</span>
              </span>
            </p>
            <p>
              {matchedPlan
                ? 'Counted once, never twice.'
                : "Tap Match so it isn't counted twice."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[15px] font-bold tabular-nums text-foreground whitespace-nowrap">
            −{formatCurrency(1400, baseCurrency)}
          </span>
          <button
            type="button"
            aria-pressed={matchedPlan}
            onClick={() => setMatchedPlan((prev) => !prev)}
            className={cn(
              'inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold shrink-0 transition-colors duration-150 active:scale-[0.985] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              matchedPlan
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-[#16181D] text-white hover:bg-[#2A2E37]',
            )}
          >
            {matchedPlan ? (
              <>
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>Matched</span>
              </>
            ) : (
              <span>Match</span>
            )}
          </button>
        </div>
      </div>

      {/* 3. Needs Project Assignment — Underlined project */}
      <div
        className={cn(
          'rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          confirmedProject ? 'bg-[#E7F8F0]' : 'bg-[#FEF5E4]',
        )}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold text-foreground">Café Central</span>
          </div>
          <div
            className={cn(
              'text-sm font-medium leading-snug space-y-0.5',
              confirmedProject ? 'text-emerald-800' : 'text-amber-900',
            )}
          >
            {confirmedProject ? (
              <p>
                Assigned to{' '}
                <span className="underline decoration-2 underline-offset-2 font-semibold">
                  Summer Trip › Food
                </span>{' '}
                and counted inside its estimate.
              </p>
            ) : (
              <>
                <p>
                  Looks like part of{' '}
                  <span className="underline decoration-2 underline-offset-2 font-semibold">
                    Summer Trip › Food
                  </span>
                  .
                </p>
                <p>Tap Confirm to assign it.</p>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[15px] font-bold tabular-nums text-foreground whitespace-nowrap">
            −{formatCurrency(18.5, baseCurrency)}
          </span>
          <button
            type="button"
            aria-pressed={confirmedProject}
            onClick={() => setConfirmedProject((prev) => !prev)}
            className={cn(
              'inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold shrink-0 transition-colors duration-150 active:scale-[0.985] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              confirmedProject
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-[#16181D] text-white hover:bg-[#2A2E37]',
            )}
          >
            {confirmedProject ? (
              <>
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>Confirmed</span>
              </>
            ) : (
              <span>Confirm</span>
            )}
          </button>
        </div>
      </div>

      {/* 4. Needs an Edit (Siri) — inline editing for unclear title and amount only */}
      <div
        className={cn(
          'rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          voiceSaved ? 'bg-[#E7F8F0]' : 'bg-[#FEF5E4]',
        )}
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          {/* Line 1: True inline editable name pill + Siri badge */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative inline-grid items-center max-w-full group/name">
              <span
                aria-hidden="true"
                className="col-start-1 row-start-1 invisible whitespace-pre overflow-hidden px-2.5 py-1 pr-7 text-[15px] font-semibold leading-snug"
              >
                {voiceTitle || 'Transaction name'}
              </span>
              <input
                type="text"
                size={1}
                value={voiceTitle}
                onChange={(e) => {
                  setVoiceTitle(e.target.value);
                  if (voiceSaved) setVoiceSaved(false);
                }}
                onFocus={() => setEditingVoiceName(true)}
                onBlur={() => {
                  setEditingVoiceName(false);
                  if (!voiceTitle.trim()) setVoiceTitle('lunch 14');
                }}
                placeholder="Transaction name"
                aria-label="Edit Siri transaction name inline"
                title="Click to edit name inline"
                className={cn(
                  'col-start-1 row-start-1 w-full min-w-0 rounded-xl px-2.5 py-1 pr-7 text-[15px] font-semibold text-foreground leading-snug transition-colors duration-150 outline-none',
                  editingVoiceName
                    ? 'bg-white ring-2 ring-ring/35'
                    : 'bg-white/75 hover:bg-white',
                )}
              />
              <Pencil
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute right-2.5 h-3.5 w-3.5 transition-opacity duration-150',
                  editingVoiceName
                    ? 'opacity-0'
                    : 'text-foreground/45 opacity-70 group-hover/name:opacity-100',
                )}
              />
            </div>
          </div>

          {/* Line 2: Clear review explanation */}
          <div
            className={cn(
              'text-sm font-medium leading-snug space-y-0.5',
              voiceSaved ? 'text-emerald-800' : 'text-amber-900',
            )}
          >
            {voiceSaved ? (
              <p>
                Saved &ldquo;{voiceTitle.trim() || 'Lunch'}&rdquo; for −
                {formatCurrency(displayVoiceAmount, baseCurrency)}.
              </p>
            ) : (
              <>
                <p>Logged by voice with an unclear title or amount.</p>
                <p>Tap the title or amount to edit inline.</p>
              </>
            )}
          </div>
        </div>

        {/* Right: True inline editable amount pill + Save/OK button (just like NeedsReviewRow) */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-full bg-white/85 hover:bg-white focus-within:bg-white focus-within:ring-2 focus-within:ring-ring/35 px-3 h-10 transition-colors">
            <span className="text-xs font-mono font-semibold text-muted-foreground mr-1.5 select-none">
              −{baseCurrency}
            </span>
            <span className="inline-grid items-center">
              <span
                aria-hidden="true"
                className="col-start-1 row-start-1 invisible whitespace-pre text-sm font-bold tabular-nums"
              >
                {voiceAmount || '0.00'}
              </span>
              <input
                type="text"
                inputMode="decimal"
                size={1}
                value={voiceAmount}
                onChange={(e) => {
                  setVoiceAmount(e.target.value);
                  if (voiceSaved) setVoiceSaved(false);
                }}
                onBlur={() => {
                  const parsed = Number.parseFloat(voiceAmount.replace(',', '.'));
                  if (Number.isFinite(parsed) && parsed > 0) {
                    setVoiceAmount(parsed.toFixed(2));
                  }
                }}
                aria-label="Edit Siri transaction amount inline"
                title="Click to edit amount inline"
                className="col-start-1 row-start-1 w-full min-w-0 bg-transparent text-left text-sm font-bold tabular-nums text-foreground outline-none"
              />
            </span>
          </div>

          <button
            type="button"
            aria-pressed={voiceSaved}
            onClick={handleVoiceConfirm}
            className={cn(
              'inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold shrink-0 transition-colors duration-150 active:scale-[0.985] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              voiceSaved
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-[#16181D] text-white hover:bg-[#2A2E37]',
            )}
          >
            {voiceSaved ? (
              <>
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>Saved</span>
              </>
            ) : (
              <span>{isVoiceEdited ? 'Save' : 'OK'}</span>
            )}
          </button>
        </div>
      </div>

      </div>

      {allDone && (
        <div className="flex items-center gap-2 px-1 pt-3 text-sm font-semibold text-emerald-800">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>All caught up. That&apos;s the whole daily routine.</span>
        </div>
      )}
    </div>
  );
}
