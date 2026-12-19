import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, Info, X } from 'lucide-react';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { getEstimateDailyRate, getSkippedProjectionDaysForEstimate } from '@/lib/recurring-matcher';
import { cn, formatDisplayDate } from '@/lib/utils';
import {
  getProjectedTone,
  PROJECTED_TONE_STYLES,
  useProjectedColorMode,
} from '@/lib/projected-color';
import type { Currency, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import { DatePopover } from '@/components/ui/date-picker';
import { addMonthsIso, formatShortNaturalDate, getTodayIso } from '@/lib/date-picker-utils';

const MONTHS_OPTIONS = [1, 3, 6, 12] as const;

const SURFACE_SKY = '#D8EEFC';
const SURFACE_STONE = 'var(--card)';

export interface ForecastProjectionData {
  currentCash: number;
  projectedCash: number;
  totalInvestments: number;
  unpaidRevenues: number;
  unpaidProjectRevenues: number;
  recurringRevenues: number;
  recurringRevenueEstimates: number;
  unpaidExpenses: number;
  unpaidProjectExpenses: number;
  recurringExpenses: number;
  recurringEstimates: number;
  unpaidInvestments: number;
  recurringInvestments: number;
  projectionDays: number;
  nonProjectProjectionDays: number;
  projectionProjectDays: number;
}

interface DashboardForecastPipelineProps {
  layout: 'math-flow' | 'result-first' | 'split-top';
  separateCurrentCash?: boolean;
  baseCurrency: Currency;
  projection: ForecastProjectionData;
  /** Fixed 12-month projection used to anchor amount column width so bars never shift across horizons */
  referenceProjection?: ForecastProjectionData;
  totalIncoming: number;
  totalOutgoing: number;
  selectedDate: string | null;
  selectedMonths: number;
  onMonthsChange: (months: number) => void;
  onDateChange: (dateStr: string) => void;
  openBlocks: Set<string>;
  toggleBlock: (key: string) => void;
  projects: Project[];
  unpaidRevenuesList: Transaction[];
  unpaidProjectRevenuesList: ProjectItem[];
  recurringRevenuesList: RecurringTransaction[];
  estimateRevenuesList: RecurringTransaction[];
  unpaidExpensesList: Transaction[];
  unpaidProjectExpensesList: ProjectItem[];
  projectEmergencyExpensesList: Array<{ project: Project; amount: number }>;
  recurringExpensesList: RecurringTransaction[];
  estimateExpensesList: RecurringTransaction[];
  unpaidInvestmentsList: Transaction[];
  recurringInvestmentsList: RecurringTransaction[];
  computeOccurrences: (rt: RecurringTransaction) => number;
  getOccurrenceDates: (rt: RecurringTransaction) => string[];
  onPlanTransaction?: () => void;
  onAddSpendingEstimate?: () => void;
  onBreakdownOpenChange?: (open: boolean) => void;
  onBreakdownOpenSettled?: () => void;
  onBreakdownCloseSettled?: () => void;
  defaultBreakdownOpen?: boolean;
}

export function ConcaveBridge({
  topColor,
  bottomColor,
  label,
  impulseKey,
  impulseColor,
  impulseDirection = 'down',
  impulseClassName,
  impulseMode = 'css',
  elastic = false,
  elasticAttach = 'top',
  topTintGradient = false,
}: {
  topColor: string;
  bottomColor: string;
  label?: string;
  impulseKey?: number;
  impulseColor?: string;
  impulseDirection?: 'down' | 'up';
  impulseClassName?: string;
  impulseMode?: 'css' | 'wave';
  elastic?: boolean;
  elasticAttach?: 'top' | 'bottom';
  topTintGradient?: boolean;
}) {
  const gradId = useId();
  const topTintGradId = useId();
  const clipId = useId();
  const flowGradId = useId();
  const width = 210;
  const r = 16;
  const c = 12.5;
  const path = `M 0 0 H ${width} V 1 C ${width - c} 1, ${width - r} 3.5, ${width - r} 13 C ${width - r} 22.5, ${width - c} 25, ${width} 25 V 26 H 0 V 25 C ${c} 25, ${r} 22.5, ${r} 13 C ${r} 3.5, ${c} 1, 0 1 Z`;
  const isUp = impulseDirection === 'up';

  return (
    <div
      className={cn(
        'relative z-10 flex w-full items-center justify-center select-none',
        elastic
          ? cn('min-h-[26px] flex-1', elasticAttach === 'top' ? 'mt-0 -mb-px' : '-mt-px mb-0')
          : '-my-px h-[26px]',
      )}
      aria-hidden="true"
    >
      <svg
        width={width}
        height={elastic ? undefined : 26}
        viewBox={`0 0 ${width} 26`}
        preserveAspectRatio={elastic ? 'none' : undefined}
        fill="none"
        className={cn(
          'block shrink-0 max-w-[calc(100%-44px)]',
          elastic && 'h-full',
        )}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={topColor} />
            <stop offset="100%" stopColor={bottomColor} />
          </linearGradient>
          {topTintGradient && (
            <linearGradient id={topTintGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#000000" stopOpacity="1" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </linearGradient>
          )}
          {impulseKey && impulseColor && (
            <>
              <clipPath id={clipId}>
                <path d={path} />
              </clipPath>
              <linearGradient
                id={flowGradId}
                x1="0"
                y1={isUp ? '1' : '0'}
                x2="0"
                y2={isUp ? '0' : '1'}
              >
                <stop offset="0%" stopColor={impulseColor} stopOpacity="1" />
                <stop
                  offset={impulseMode === 'wave' ? '28.89%' : '65%'}
                  stopColor={impulseColor}
                  stopOpacity="1"
                />
                <stop offset="100%" stopColor={impulseColor} stopOpacity="0" />
              </linearGradient>
            </>
          )}
        </defs>
        <path d={path} fill={`url(#${gradId})`} />
        {topTintGradient && (
          <path
            data-bridge-top-tint
            d={path}
            fill={`url(#${topTintGradId})`}
            className="pointer-events-none opacity-0 transition-opacity duration-150"
          />
        )}
        {impulseKey && impulseColor && (
          <g key={impulseKey} clipPath={`url(#${clipId})`}>
            {impulseMode === 'wave' ? (
              <rect
                x="0"
                y="0"
                width={width}
                height="90"
                fill={`url(#${flowGradId})`}
                style={{
                  transform: 'translateY(var(--review-bridge-y, -90px))',
                  willChange: 'transform',
                }}
              />
            ) : (
              <rect
                x="0"
                y={isUp ? -14 : 0}
                width={width}
                height="40"
                fill={`url(#${flowGradId})`}
                className={
                  impulseClassName ??
                  (isUp
                    ? 'animate-joint-impulse-flow-up'
                    : 'animate-joint-impulse-flow-down')
                }
              />
            )}
          </g>
        )}
      </svg>
      {label && (
        <span className="pointer-events-none absolute inline-flex items-center gap-1 rounded-full bg-white/92 px-3 py-0.5 text-xs font-medium text-foreground/75 tabular-nums shadow-[0_1px_2px_rgba(22,24,29,0.06)]">
          {label}
        </span>
      )}
    </div>
  );
}

function ConcaveControlBridge({
  topColor,
  bottomColor,
  children,
}: {
  topColor: string;
  bottomColor: string;
  children: React.ReactNode;
}) {
  const leftGradId = useId();
  const rightGradId = useId();

  return (
    <div className="relative z-30 -my-px flex w-full justify-center px-6">
      <div className="inline-flex max-w-full items-stretch sm:items-center">
        <svg
          viewBox="0 0 28 26"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
          className="w-7 sm:h-[26px] shrink-0 -mr-px block"
        >
          <defs>
            <linearGradient id={leftGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={topColor} />
              <stop offset="100%" stopColor={bottomColor} />
            </linearGradient>
          </defs>
          <path
            d="M 0 0 H 28 V 26 H 0 V 25 C 22 25, 28 22.5, 28 13 C 28 3.5, 22 1, 0 1 Z"
            fill={`url(#${leftGradId})`}
          />
        </svg>

        <div
          className="relative z-10 flex min-w-0 items-center justify-center py-1.5 sm:py-0 sm:h-[26px] px-3 sm:px-4 overflow-visible"
          style={{
            background: `linear-gradient(to bottom, ${topColor} 0%, ${bottomColor} 100%)`,
          }}
        >
          {children}
        </div>

        <svg
          viewBox="0 0 28 26"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
          className="w-7 sm:h-[26px] shrink-0 -ml-px block"
        >
          <defs>
            <linearGradient id={rightGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={topColor} />
              <stop offset="100%" stopColor={bottomColor} />
            </linearGradient>
          </defs>
          <path
            d="M 0 0 H 28 V 1 C 6 1, 0 3.5, 0 13 C 0 22.5, 6 25, 28 25 V 26 H 0 Z"
            fill={`url(#${rightGradId})`}
          />
        </svg>
      </div>
    </div>
  );
}

function HorizontalConcaveBridge({
  leftColor,
  rightColor,
}: {
  leftColor: string;
  rightColor: string;
}) {
  const gradId = useId();

  return (
    <div
      className="relative z-10 -mx-px hidden sm:flex w-[26px] shrink-0 items-center justify-center select-none"
      aria-hidden="true"
    >
      <svg
        width="26"
        height="68"
        viewBox="0 0 26 68"
        fill="none"
        className="block shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={leftColor} />
            <stop offset="100%" stopColor={rightColor} />
          </linearGradient>
        </defs>
        <path
          d="M 0 0 H 1 C 1 12.5, 3.5 16, 13 16 C 22.5 16, 25 12.5, 25 0 H 26 V 68 H 25 C 25 55.5, 22.5 52, 13 52 C 3.5 52, 1 55.5, 1 68 H 0 Z"
          fill={`url(#${gradId})`}
        />
      </svg>
      <span className="pointer-events-none absolute inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/92 text-xs font-semibold text-foreground/75 shadow-[0_1px_2px_rgba(22,24,29,0.06)]">
        →
      </span>
    </div>
  );
}

function useElasticDrawer({
  initialOpen = false,
  resetDeps = [],
  onOpenChange,
  onOpenSettled,
  onCloseSettled,
}: {
  initialOpen?: boolean;
  resetDeps?: unknown[];
  onOpenChange?: (open: boolean) => void;
  onOpenSettled?: () => void;
  onCloseSettled?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [isDrawerActive, setIsDrawerActive] = useState(initialOpen);
  const [bounceTick, setBounceTick] = useState(0);
  const isOpenRef = useRef(isOpen);
  const clipRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<Animation | null>(null);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useLayoutEffect(() => {
    animRef.current?.cancel();
    animRef.current = null;
    const clipEl = clipRef.current;
    if (!clipEl) return;
    clipEl.style.height = isOpenRef.current ? 'auto' : '0px';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, resetDeps);

  useEffect(() => {
    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, []);

  const toggle = () => {
    const nextOpen = !isOpen;
    setBounceTick((n) => n + 1);
    setIsOpen(nextOpen);
    onOpenChange?.(nextOpen);

    const clipEl = clipRef.current;
    const cardEl = cardRef.current;
    if (!clipEl || !cardEl) {
      setIsDrawerActive(nextOpen);
      if (nextOpen) {
        requestAnimationFrame(() => onOpenSettled?.());
      } else {
        onCloseSettled?.();
      }
      return;
    }

    const rawCurrentHeight = clipEl.getBoundingClientRect().height;
    animRef.current?.cancel();
    animRef.current = null;

    // 24px overlap behind the parent card's rounded-3xl corners (-mt-6 / -mb-6)
    // so the drawer slides smoothly behind the actual rounded edge with no flat clip line.
    const tuckedHeight = 23;
    // 23px corner tuck + 26px resting ConcaveBridge (-1px overlap) + card height
    const naturalHeight = cardEl.getBoundingClientRect().height + 48;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof clipEl.animate !== 'function') {
      clipEl.style.height = nextOpen ? 'auto' : '0px';
      setIsDrawerActive(nextOpen);
      if (nextOpen) {
        requestAnimationFrame(() => onOpenSettled?.());
      } else {
        onCloseSettled?.();
      }
      return;
    }

    const startHeight = isDrawerActive ? Math.max(tuckedHeight, rawCurrentHeight) : tuckedHeight;
    setIsDrawerActive(true);
    clipEl.style.height = `${startHeight}px`;

    if (nextOpen) {
      const overshoot = naturalHeight + 12;
      const anim = clipEl.animate(
        [
          { height: `${startHeight}px`, easing: 'cubic-bezier(0.2, 1, 0.32, 1)' },
          { height: `${overshoot}px`, offset: 0.72, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
          { height: `${naturalHeight}px` },
        ],
        { duration: 340, fill: 'none' },
      );
      animRef.current = anim;
      anim.onfinish = () => {
        if (animRef.current === anim) {
          animRef.current = null;
          clipEl.style.height = 'auto';
          onOpenSettled?.();
        }
      };
    } else {
      const tug = startHeight + 8;
      const anim = clipEl.animate(
        [
          { height: `${startHeight}px`, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
          { height: `${tug}px`, offset: 0.2, easing: 'cubic-bezier(0.6, 0, 0.85, 0.3)' },
          { height: `${tuckedHeight}px` },
        ],
        { duration: 280, fill: 'none' },
      );
      animRef.current = anim;
      anim.onfinish = () => {
        if (animRef.current === anim) {
          animRef.current = null;
          clipEl.style.height = '0px';
          setIsDrawerActive(false);
          onCloseSettled?.();
        }
      };
    }
  };

  const bounceClass =
    bounceTick > 0
      ? bounceTick % 2 === 1
        ? 'animate-flow-strip-bounce-a'
        : 'animate-flow-strip-bounce-b'
      : undefined;

  return { isOpen, isDrawerActive, bounceClass, clipRef, cardRef, toggle };
}

export function CurrentCashCard({
  currentCash,
  totalInvestments,
  baseCurrency,
  accountsContent,
  defaultAccountsOpen = false,
}: {
  currentCash: number;
  totalInvestments: number;
  baseCurrency: Currency;
  accountsContent?: React.ReactNode;
  defaultAccountsOpen?: boolean;
}) {
  const accountsPanelId = useId();
  const hasDrawer = Boolean(accountsContent);
  const drawer = useElasticDrawer({
    initialOpen: hasDrawer ? defaultAccountsOpen : false,
  });

  const innerContent = (
    <>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold tracking-[-0.01em] text-sky-900">
          Today, you have
        </h2>
        <p className="text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08] tabular-nums text-foreground">
          {formatCurrency(currentCash, baseCurrency)}
        </p>
      </div>

      {totalInvestments > 0 && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs font-medium text-foreground/80 tabular-nums">
          <span className="h-2 w-2 rounded-full bg-amber-600 shrink-0" aria-hidden="true" />
          <span>Invested {formatCurrency(totalInvestments, baseCurrency)}</span>
        </span>
      )}
    </>
  );

  if (!hasDrawer) {
    return (
      <div
        className="rounded-3xl p-6 sm:p-7 flex flex-wrap items-end justify-between gap-3"
        style={{ backgroundColor: SURFACE_SKY }}
      >
        {innerContent}
      </div>
    );
  }

  return (
    <section aria-label="Current cash and accounts" className="flex flex-col">
      <button
        type="button"
        aria-expanded={drawer.isOpen}
        aria-controls={accountsPanelId}
        title={drawer.isOpen ? 'Hide accounts' : 'Show accounts'}
        onClick={drawer.toggle}
        style={{ backgroundColor: SURFACE_SKY }}
        className="peer/cash relative z-20 w-full text-left rounded-3xl p-6 sm:p-7 cursor-pointer select-none outline-none transition-[filter] duration-150 hover:brightness-[0.985] focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div
          className={cn(
            'w-full flex flex-wrap items-end justify-between gap-3 origin-center',
            drawer.bounceClass,
          )}
        >
          {innerContent}
        </div>
      </button>

      <div
        ref={drawer.clipRef}
        id={accountsPanelId}
        aria-hidden={!drawer.isOpen}
        inert={!drawer.isOpen}
        className={cn(
          'relative z-10 overflow-hidden flex flex-col justify-end peer-hover/cash:[&_[data-bridge-top-tint]]:opacity-[0.015]',
          drawer.isDrawerActive ? '-mt-6' : 'mt-0',
          !drawer.isOpen && 'pointer-events-none',
        )}
      >
        <div className="flex flex-col min-h-full shrink-0 pt-[23px]">
          <ConcaveBridge
            topColor={SURFACE_SKY}
            bottomColor={SURFACE_STONE}
            elastic
            elasticAttach="top"
            topTintGradient
          />
          <div ref={drawer.cardRef} className="shrink-0">
            {accountsContent}
          </div>
        </div>
      </div>
    </section>
  );
}

export function DashboardForecastPipeline({
  layout,
  separateCurrentCash = false,
  baseCurrency,
  projection,
  referenceProjection,
  totalIncoming,
  totalOutgoing,
  selectedDate,
  selectedMonths,
  onMonthsChange,
  onDateChange,
  openBlocks,
  toggleBlock,
  projects,
  unpaidRevenuesList,
  unpaidProjectRevenuesList,
  recurringRevenuesList,
  estimateRevenuesList,
  unpaidExpensesList,
  unpaidProjectExpensesList,
  projectEmergencyExpensesList,
  recurringExpensesList,
  estimateExpensesList,
  unpaidInvestmentsList,
  recurringInvestmentsList,
  computeOccurrences,
  getOccurrenceDates,
  onPlanTransaction: _onPlanTransaction,
  onAddSpendingEstimate,
  onBreakdownOpenChange,
  onBreakdownOpenSettled,
  onBreakdownCloseSettled,
  defaultBreakdownOpen = false,
}: DashboardForecastPipelineProps) {
  const [projectedColorMode] = useProjectedColorMode();
  const netDelta = projection.projectedCash - projection.currentCash;
  const isDeltaPositive = netDelta >= 0;
  const projectedTone = getProjectedTone(
    projection.currentCash,
    projection.projectedCash,
    projectedColorMode,
  );
  const projectedStyle = PROJECTED_TONE_STYLES[projectedTone];
  const projectedHeading = selectedDate
    ? `On the ${formatDisplayDate(selectedDate)}, you will have`
    : `In ${selectedMonths} ${selectedMonths === 1 ? 'month' : 'months'}, you will have`;
  const breakdownHorizonLabel = selectedDate
    ? `until ${formatDisplayDate(selectedDate)}`
    : `${selectedMonths} ${selectedMonths === 1 ? 'month' : 'months'}`;
  const todayIso = getTodayIso();
  const shortHorizonLabel = selectedDate ? formatDisplayDate(selectedDate) : `${selectedMonths}mo`;
  const projectedSurface = projectedStyle.pipelineSurface;

  // Collapsible Cash Flow Breakdown drawer
  const breakdownPanelId = useId();
  const breakdownDrawer = useElasticDrawer({
    initialOpen: defaultBreakdownOpen,
    resetDeps: [layout, separateCurrentCash],
    onOpenChange: onBreakdownOpenChange,
    onOpenSettled: onBreakdownOpenSettled,
    onCloseSettled: onBreakdownCloseSettled,
  });
  const { isOpen: isBreakdownOpen, isDrawerActive } = breakdownDrawer;

  // Contiguous color impulse flowing from Projected Cash through the joint into Cash Flow Breakdown
  const horizonKey = selectedDate ? `date:${selectedDate}` : `months:${selectedMonths}`;
  const prevHorizonKeyRef = useRef(horizonKey);
  const [impulse, setImpulse] = useState<{ id: number; color: string } | null>(null);

  useEffect(() => {
    if (prevHorizonKeyRef.current === horizonKey) return;
    prevHorizonKeyRef.current = horizonKey;
    if (!isBreakdownOpen) return;

    setImpulse((prev) => ({ id: (prev?.id ?? 0) + 1, color: projectedSurface }));
  }, [horizonKey, projectedSurface, isBreakdownOpen]);

  useEffect(() => {
    if (!impulse) return;
    const timer = window.setTimeout(() => {
      setImpulse((current) => (current?.id === impulse.id ? null : current));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [impulse]);

  const isUpwardImpulse = layout === 'math-flow';

  const maxMagnitude = Math.max(
    Math.abs(projection.currentCash),
    projection.unpaidRevenues,
    projection.unpaidProjectRevenues,
    projection.recurringRevenues,
    projection.recurringRevenueEstimates,
    projection.unpaidExpenses,
    projection.unpaidProjectExpenses,
    projection.recurringExpenses,
    projection.recurringEstimates,
    projection.unpaidInvestments + projection.recurringInvestments,
    1,
  );

  const barPct = (amount: number) =>
    `${Math.min(100, Math.max(0, (Math.abs(amount) / maxMagnitude) * 100)).toFixed(1)}%`;

  // Shared label & amount widths across all visible breakdown rows so the bar
  // track is centered cleanly between the rightmost edge of the longest label
  // and the leftmost edge of the longest formatted amount.
  const visibleBreakdownLabels = [
    'Unpaid Revenues',
    'Unpaid Project Revenues',
    'Recurring Revenues',
    ...(estimateRevenuesList.length > 0 ? ['Revenue Estimates'] : []),
    'Unpaid Expenses',
    'Unpaid Project Expenses',
    'Recurring Expenses',
    'Spending Estimates',
    ...((projection.unpaidInvestments + projection.recurringInvestments) > 0
      ? ['Future Investments']
      : []),
  ];
  const collectBreakdownAmounts = (p: ForecastProjectionData) => [
    `+${formatCurrency(p.unpaidRevenues, baseCurrency)}`,
    `+${formatCurrency(p.unpaidProjectRevenues, baseCurrency)}`,
    `+${formatCurrency(p.recurringRevenues, baseCurrency)}`,
    ...(estimateRevenuesList.length > 0
      ? [`+${formatCurrency(p.recurringRevenueEstimates, baseCurrency)}`]
      : []),
    `−${formatCurrency(p.unpaidExpenses, baseCurrency)}`,
    `−${formatCurrency(p.unpaidProjectExpenses, baseCurrency)}`,
    `−${formatCurrency(p.recurringExpenses, baseCurrency)}`,
    `−${formatCurrency(p.recurringEstimates, baseCurrency)}`,
    ...((p.unpaidInvestments + p.recurringInvestments) > 0
      ? [`−${formatCurrency(p.unpaidInvestments + p.recurringInvestments, baseCurrency)}`]
      : []),
  ];
  const visibleBreakdownAmounts = [
    ...collectBreakdownAmounts(projection),
    ...(referenceProjection ? collectBreakdownAmounts(referenceProjection) : []),
  ];

  const renderHorizonControls = () => {
    const hasCustomDate = Boolean(selectedDate);
    const activePillStyle = { backgroundColor: projectedSurface };
    const activePillTextClass = projectedStyle.headingTextClass;

    return (
      <div
        role="group"
        aria-label="Projection horizon"
        className="inline-flex max-w-full flex-wrap sm:flex-nowrap items-center justify-center gap-0.5 rounded-full bg-background p-1"
      >
        <div className="inline-flex w-[216px] shrink-0 items-center gap-0.5">
          {MONTHS_OPTIONS.map((m) => {
            const active = !hasCustomDate && selectedMonths === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => onMonthsChange(m)}
                style={active ? activePillStyle : undefined}
                className={cn(
                  'inline-flex h-7 items-center justify-center rounded-full text-xs tabular-nums transition-[color,background-color] duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap',
                  active
                    ? cn('w-[84px] shrink-0 font-semibold', activePillTextClass)
                    : 'flex-1 font-medium text-foreground/70 hover:text-foreground hover:bg-muted',
                )}
              >
                {active ? `${m} ${m === 1 ? 'month' : 'months'}` : `${m}mo`}
              </button>
            );
          })}
        </div>

        <span
          className="hidden sm:block mx-1 h-4 w-px shrink-0 bg-foreground/12"
          aria-hidden="true"
        />

        <div
          style={hasCustomDate ? activePillStyle : undefined}
          className={cn(
            'inline-flex h-7 w-[152px] shrink-0 items-center justify-between rounded-full transition-[color,background-color] duration-150 focus-within:ring-2 focus-within:ring-ring',
            hasCustomDate
              ? cn('font-semibold', activePillTextClass)
              : 'bg-background hover:bg-muted text-foreground/80',
          )}
        >
          <DatePopover
            value={selectedDate}
            minDate={todayIso}
            defaultMonth={addMonthsIso(todayIso, selectedMonths)}
            onChange={onDateChange}
            align="end"
          >
            <button
              type="button"
              aria-label={hasCustomDate ? `Target date: ${formatDisplayDate(selectedDate!)}` : 'Pick target date'}
              className={cn(
                'inline-flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-transparent text-xs tabular-nums outline-none cursor-pointer pl-2.5 pr-1 whitespace-nowrap',
                hasCustomDate ? cn('font-semibold', activePillTextClass) : 'font-medium',
              )}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
              <span className="truncate">{hasCustomDate ? formatShortNaturalDate(selectedDate) : 'Pick a date'}</span>
            </button>
          </DatePopover>
          {hasCustomDate && (
            <button
              type="button"
              onClick={() => onDateChange('')}
              aria-label="Reset custom projection date"
              title="Return to month preset"
              className={cn(
                'inline-flex h-6 w-6 mr-0.5 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer outline-none',
                projectedStyle.pillCloseClass,
              )}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderExpandableRow = (opts: {
    keyId: string;
    label: string;
    amount: number;
    prefix: '+' | '−';
    dotClass: string;
    barClass: string;
    amountClass: string;
    children: React.ReactNode;
  }) => {
    const isOpen = openBlocks.has(opts.keyId);
    return (
      <div key={opts.keyId} className="py-1">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => toggleBlock(opts.keyId)}
          className="w-full rounded-xl px-2.5 py-2.5 grid grid-cols-[minmax(0,1fr)_auto_16px] sm:grid-cols-[auto_minmax(44px,1fr)_auto_16px] items-center gap-x-3 text-left hover:bg-white/85 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={cn('h-2 w-2 rounded-full shrink-0', opts.dotClass)} aria-hidden="true" />
            <span className="inline-grid items-center min-w-0">
              {visibleBreakdownLabels.map((lbl) => (
                <span
                  key={lbl}
                  aria-hidden="true"
                  className="hidden sm:block col-start-1 row-start-1 invisible whitespace-nowrap text-sm font-medium"
                >
                  {lbl}
                </span>
              ))}
              <span className="col-start-1 row-start-1 text-sm font-medium text-foreground truncate">
                {opts.label}
              </span>
            </span>
          </div>
          <div className="hidden sm:flex items-center justify-center min-w-0" aria-hidden="true">
            <div className="w-full max-w-20 h-1.5 rounded-full bg-foreground/[0.06] overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out-expo)]', opts.barClass)}
                style={{ width: barPct(opts.amount) }}
              />
            </div>
          </div>
          <span className="inline-grid items-center justify-items-end">
            {visibleBreakdownAmounts.map((amt, idx) => (
              <span
                key={idx}
                aria-hidden="true"
                className="hidden sm:block col-start-1 row-start-1 invisible whitespace-nowrap text-sm font-semibold tabular-nums"
              >
                {amt}
              </span>
            ))}
            <span className={cn('col-start-1 row-start-1 text-sm font-semibold tabular-nums whitespace-nowrap text-right', opts.amountClass)}>
              {opts.prefix}
              {formatCurrency(opts.amount, baseCurrency)}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 text-muted-foreground transition-transform duration-150 shrink-0',
              isOpen && 'rotate-180 text-foreground',
            )}
          />
        </button>

        {isOpen && (
          <div className="pl-7 pr-3 pt-1 pb-3 space-y-1.5">
            {opts.children}
          </div>
        )}
      </div>
    );
  };

  /* ── Shared Incomings / Outgoing | Net summary strip (fixed equal columns) ── */
  const renderFlowSummaryStrip = (surfaceClass: string, interactive = false) => {
    const isAllZero =
      Math.abs(totalIncoming) < 0.005 &&
      Math.abs(totalOutgoing) < 0.005 &&
      Math.abs(netDelta) < 0.005;

    const content = isAllZero ? (
      <div className="min-h-[38px] flex items-center justify-center text-center">
        <span className="text-sm font-medium text-foreground/75">
          You currently have nothing planned ahead.
        </span>
      </div>
    ) : (
      <>
        <div className="min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 h-4 text-xs leading-4 font-medium text-emerald-800/85">
            <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
            <span>Incomings</span>
          </span>
          <span className="text-sm leading-5 font-semibold text-emerald-800 truncate">
            +{formatCurrency(totalIncoming, baseCurrency)}
          </span>
        </div>

        <div className="min-w-0 flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 h-4 text-xs leading-4 font-medium text-rose-800/85">
            <span className="h-2 w-2 rounded-full bg-rose-600 shrink-0" aria-hidden="true" />
            <span>Outgoing</span>
          </span>
          <span className="text-sm leading-5 font-semibold text-rose-800 truncate">
            −{formatCurrency(totalOutgoing, baseCurrency)}
          </span>
        </div>

        <div className="min-w-0 flex flex-col gap-0.5 pt-2.5 sm:pt-0 border-t sm:border-t-0 sm:border-l border-foreground/12 sm:pl-4">
          <span className="flex items-center h-4 text-xs leading-4 font-medium text-foreground/65">
            Net
          </span>
          <span
            className={cn(
              'text-sm leading-5 font-semibold truncate',
              isDeltaPositive ? 'text-emerald-800' : 'text-rose-800',
            )}
          >
            {isDeltaPositive ? '+' : ''}
            {formatCurrency(netDelta, baseCurrency)}
          </span>
        </div>
      </>
    );

    const layoutClass = isAllZero
      ? 'flex items-center justify-center'
      : 'grid grid-cols-1 sm:grid-cols-3 gap-3 items-start';

    if (!interactive) {
      return (
        <div className={cn('rounded-2xl px-4 py-3 tabular-nums', layoutClass, surfaceClass)}>
          {content}
        </div>
      );
    }

    return (
      <button
        type="button"
        aria-expanded={isBreakdownOpen}
        aria-controls={breakdownPanelId}
        title={isBreakdownOpen ? 'Hide cash flow breakdown' : 'Show cash flow breakdown'}
        onClick={breakdownDrawer.toggle}
        className={cn(
          'w-full text-left rounded-2xl px-4 py-3 tabular-nums origin-center cursor-pointer select-none outline-none transition-colors duration-150 hover:bg-white/85 focus-visible:ring-2 focus-visible:ring-ring',
          layoutClass,
          surfaceClass,
          breakdownDrawer.bounceClass,
        )}
      >
        {content}
      </button>
    );
  };

  const formatShortDatePreview = (dateStr: string) => {
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[3]}/${match[2]}/${match[1].slice(2)}`;
    return formatDisplayDate(dateStr);
  };

  const renderCompactHorizonControls = () => {
    const hasCustomDate = Boolean(selectedDate);
    const activePillStyle = { backgroundColor: projectedSurface };
    const activePillTextClass = projectedStyle.headingTextClass;

    return (
      <div
        role="group"
        aria-label="Projection horizon"
        className="inline-flex h-6 -my-0.5 shrink-0 items-center gap-0.5 rounded-full bg-background p-0.5"
      >
        <div className="inline-flex w-[162px] shrink-0 items-center gap-0.5">
          {MONTHS_OPTIONS.map((m) => {
            const active = !hasCustomDate && selectedMonths === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => onMonthsChange(m)}
                style={active ? activePillStyle : undefined}
                className={cn(
                  'inline-flex h-5 items-center justify-center rounded-full text-xs leading-none tabular-nums transition-[color,background-color] duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap',
                  active
                    ? cn('w-[68px] shrink-0 font-semibold', activePillTextClass)
                    : 'flex-1 font-medium text-foreground/70 hover:text-foreground hover:bg-muted',
                )}
              >
                {active ? `${m} ${m === 1 ? 'month' : 'months'}` : `${m}m`}
              </button>
            );
          })}
        </div>

        <span className="ml-0.5 h-3 w-px shrink-0 bg-foreground/12" aria-hidden="true" />

        <div
          style={hasCustomDate ? activePillStyle : undefined}
          className={cn(
            'relative inline-flex h-5 w-[84px] shrink-0 items-center justify-between rounded-full transition-[color,background-color] duration-150',
            hasCustomDate
              ? cn('font-semibold', activePillTextClass)
              : 'text-foreground/65 hover:text-foreground hover:bg-muted',
          )}
        >
          <DatePopover
            value={selectedDate}
            minDate={todayIso}
            defaultMonth={addMonthsIso(todayIso, selectedMonths)}
            onChange={onDateChange}
            align="end"
          >
            <button
              type="button"
              aria-label={hasCustomDate ? `Target date: ${formatDisplayDate(selectedDate!)}` : 'Pick target date'}
              title={hasCustomDate ? `Target date: ${formatDisplayDate(selectedDate!)}` : 'Pick target date'}
              className={cn(
                'inline-flex h-5 min-w-0 flex-1 items-center gap-1 rounded-full text-xs leading-none tabular-nums cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap',
                hasCustomDate ? 'pl-1.5 pr-0.5 font-semibold' : 'pl-0.5 pr-1.5 justify-between font-medium',
              )}
            >
              <span>{hasCustomDate ? formatShortDatePreview(selectedDate!) : 'Date'}</span>
              {!hasCustomDate && <Calendar className="h-3 w-3 shrink-0 opacity-75" />}
            </button>
          </DatePopover>

          {hasCustomDate && (
            <button
              type="button"
              onClick={() => onDateChange('')}
              aria-label="Reset custom projection date"
              title="Return to month preset"
              className={cn(
                'inline-flex h-4 w-4 mr-0.5 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                projectedStyle.pillCloseClass,
              )}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  /* ── Segment 1: Current Cash (Sky, compact) ── */
  const currentCashSegment = (
    <CurrentCashCard
      currentCash={projection.currentCash}
      totalInvestments={projection.totalInvestments}
      baseCurrency={baseCurrency}
    />
  );

  /* ── Segment 2: Cash Flow Equation (Warm Stone) ── */
  const equationSegment = (
    <div
      className="relative overflow-hidden rounded-3xl p-6 sm:p-7"
      style={{ backgroundColor: SURFACE_STONE }}
    >
      {impulse && (
        <div
          key={impulse.id}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-3xl"
        >
          <div
            className={cn(
              'absolute inset-x-0 h-[145%]',
              isUpwardImpulse
                ? 'bottom-0 animate-breakdown-impulse-flow-up'
                : 'top-0 animate-breakdown-impulse-flow-down',
            )}
            style={{
              background: isUpwardImpulse
                ? `linear-gradient(to top, ${impulse.color} 0%, ${impulse.color} 70%, transparent 100%)`
                : `linear-gradient(to bottom, ${impulse.color} 0%, ${impulse.color} 70%, transparent 100%)`,
            }}
          />
        </div>
      )}

      <div className="relative z-10 space-y-5">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
              Cash Flow Breakdown{' '}
              <span className="text-base font-medium text-muted-foreground">
                ({breakdownHorizonLabel})
              </span>
            </h2>
          </div>

          {!separateCurrentCash && layout === 'split-top' && renderHorizonControls()}
          {!separateCurrentCash && layout === 'split-top' && renderFlowSummaryStrip('bg-white/80')}
        </div>

        {/* Incomings */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground pb-1">Incomings</h3>
          <div className="divide-y divide-border/50">
            {renderExpandableRow({
              keyId: 'unpaid-revenues',
              label: 'Unpaid Revenues',
              amount: projection.unpaidRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidRevenuesList.length} {unpaidRevenuesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidRevenuesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidRevenuesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">{t.description}</span>
                        <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                          +{formatCurrency(t.amount, t.currency)}
                        </span>
                      </div>
                    ))
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'unpaid-project-revenues',
              label: 'Unpaid Project Revenues',
              amount: projection.unpaidProjectRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidProjectRevenuesList.length} {unpaidProjectRevenuesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidProjectRevenuesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidProjectRevenuesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>
                            {i.description}
                          </span>
                          <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                            +{formatCurrency(i.amount, i.currency)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'recurring-revenues',
              label: 'Recurring Revenues',
              amount: projection.recurringRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (() => {
                const active = recurringRevenuesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {active.length} recurring {active.length === 1 ? 'item' : 'items'}
                    </p>
                    {active.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No items in this window</p>
                    ) : (
                      active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                            <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                              >
                                <Info className="h-3 w-3" />
                              </span>
                            </span>
                            <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                              +{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })(),
            })}

            {estimateRevenuesList.length > 0 && renderExpandableRow({
              keyId: 'revenue-estimates',
              label: 'Revenue Estimates',
              amount: projection.recurringRevenueEstimates,
              prefix: '+',
              dotClass: 'bg-teal-600',
              barClass: 'bg-teal-600/75',
              amountClass: 'text-teal-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {estimateRevenuesList.length} {estimateRevenuesList.length === 1 ? 'estimate' : 'estimates'} · daily rate × {projection.projectionDays} days
                  </p>
                  {estimateRevenuesList.map(est => {
                    const daily = getEstimateDailyRate(est.amount, est.frequency);
                    const skippedDays = getSkippedProjectionDaysForEstimate(est, projects, selectedDate, selectedMonths);
                    const effectiveDays = Math.max(0, projection.projectionDays - skippedDays);
                    const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                    return (
                      <div key={est.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          {est.description}{' '}
                          <span className="text-muted-foreground tabular-nums">
                            ({formatCurrency(daily, est.currency)}/d
                            {skippedDays > 0
                              ? ` · ${effectiveDays}d, excl. ${skippedDays}d projects`
                              : ''})
                          </span>
                        </span>
                        <span className="font-medium tabular-nums text-teal-700 shrink-0">
                          +{formatCurrency(totalInBase, baseCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </>
              ),
            })}
          </div>
        </div>

        {/* Outgoing */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground pb-1">Outgoing</h3>
          <div className="divide-y divide-border/50">
            {renderExpandableRow({
              keyId: 'unpaid-expenses',
              label: 'Unpaid Expenses',
              amount: projection.unpaidExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidExpensesList.length} {unpaidExpensesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidExpensesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidExpensesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">{t.description}</span>
                        <span className="font-medium tabular-nums text-rose-700 shrink-0">
                          −{formatCurrency(t.amount, t.currency)}
                        </span>
                      </div>
                    ))
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'unpaid-project-expenses',
              label: 'Unpaid Project Expenses',
              amount: projection.unpaidProjectExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (() => {
                const totalCount = unpaidProjectExpensesList.length + projectEmergencyExpensesList.length;
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {totalCount} {totalCount === 1 ? 'item' : 'items'}
                    </p>
                    {totalCount === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                    {unpaidProjectExpensesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>
                            {i.description}
                          </span>
                          <span className="font-medium tabular-nums text-rose-700 shrink-0">
                            −{formatCurrency(i.amount, i.currency)}
                          </span>
                        </div>
                      );
                    })}
                    {projectEmergencyExpensesList.map(({ project: proj, amount }) => (
                      <div key={`emergency-${proj.id}`} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          <span className="text-muted-foreground">{proj.name} · </span>
                          Emergency (+{proj.emergencyPercent}%)
                        </span>
                        <span className="font-medium tabular-nums text-rose-700 shrink-0">
                          −{formatCurrency(amount, baseCurrency)}
                        </span>
                      </div>
                    ))}
                  </>
                );
              })(),
            })}

            {renderExpandableRow({
              keyId: 'recurring-expenses',
              label: 'Recurring Expenses',
              amount: projection.recurringExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (() => {
                const active = recurringExpensesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {active.length} recurring {active.length === 1 ? 'item' : 'items'}
                    </p>
                    {active.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No items in this window</p>
                    ) : (
                      active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                            <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                              >
                                <Info className="h-3 w-3" />
                              </span>
                            </span>
                            <span className="font-medium tabular-nums text-rose-700 shrink-0">
                              −{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })(),
            })}

            {renderExpandableRow({
              keyId: 'spending-estimates',
              label: 'Spending Estimates',
              amount: projection.recurringEstimates,
              prefix: '−',
              dotClass: 'bg-sky-600',
              barClass: 'bg-sky-600/75',
              amountClass: 'text-sky-800',
              children: estimateExpensesList.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onAddSpendingEstimate?.()}
                  className="w-full text-left py-1 text-xs font-medium text-sky-800 hover:text-sky-900 hover:underline underline-offset-4 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Add your first spending estimate
                </button>
              ) : (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {estimateExpensesList.length} {estimateExpensesList.length === 1 ? 'estimate' : 'estimates'} · daily rate × {projection.projectionDays} days
                  </p>
                  {estimateExpensesList.map(est => {
                    const daily = getEstimateDailyRate(est.amount, est.frequency);
                    const skippedDays = getSkippedProjectionDaysForEstimate(est, projects, selectedDate, selectedMonths);
                    const effectiveDays = Math.max(0, projection.projectionDays - skippedDays);
                    const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                    return (
                      <div key={est.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          {est.description}{' '}
                          <span className="text-muted-foreground tabular-nums">
                            ({formatCurrency(daily, est.currency)}/d
                            {skippedDays > 0
                              ? ` · ${effectiveDays}d, excl. ${skippedDays}d projects`
                              : ''})
                          </span>
                        </span>
                        <span className="font-medium tabular-nums text-sky-800 shrink-0">
                          −{formatCurrency(totalInBase, baseCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </>
              ),
            })}

            {(projection.unpaidInvestments + projection.recurringInvestments) > 0 && renderExpandableRow({
              keyId: 'future-investments',
              label: 'Future Investments',
              amount: projection.unpaidInvestments + projection.recurringInvestments,
              prefix: '−',
              dotClass: 'bg-amber-600',
              barClass: 'bg-amber-600/75',
              amountClass: 'text-amber-800',
              children: (
                <>
                  {unpaidInvestmentsList.length > 0 && (
                    <>
                      <p className="text-xs font-medium text-muted-foreground">One-time ({unpaidInvestmentsList.length})</p>
                      {unpaidInvestmentsList.map(t => (
                        <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">{t.description}</span>
                          <span className="font-medium tabular-nums text-amber-800 shrink-0">
                            −{formatCurrency(t.amount, t.currency)}
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                  {(() => {
                    const activeRec = recurringInvestmentsList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                    return activeRec.length > 0 ? (
                      <>
                        <p className="text-xs font-medium text-muted-foreground pt-1">Recurring ({activeRec.length})</p>
                        {activeRec.map(({ t, occ }) => {
                          const occurrenceDates = getOccurrenceDates(t);
                          return (
                            <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                              <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{t.description} ×{occ}</span>
                                <span
                                  title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                  className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                                >
                                  <Info className="h-3 w-3" />
                                </span>
                              </span>
                              <span className="font-medium tabular-nums text-amber-800 shrink-0">
                                −{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                              </span>
                            </div>
                          );
                        })}
                      </>
                    ) : null;
                  })()}
                </>
              ),
            })}
          </div>
        </div>

        {/* Smart footer: shown when breakdown sits below Projected Cash and rows are expanded */}
        {(layout === 'result-first' || layout === 'split-top') && openBlocks.size > 0 && (
          <div className="pt-4 border-t border-border/60 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground tabular-nums">
              = {projectedHeading}
            </span>
            <span
              className={cn(
                'text-lg font-semibold tabular-nums',
                projectedStyle.summaryTextClass,
              )}
            >
              {formatCurrency(projection.projectedCash, baseCurrency)}
            </span>
          </div>
        )}
      </div>
    </div>
  );

  /* ── Segment 3: Projected Cash (Emerald or Rose) ── */
  const projectedCashSegment = (
    <div
      className="relative z-20 rounded-3xl p-6 sm:p-7 space-y-4"
      style={{ backgroundColor: projectedSurface }}
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h2
            className={cn(
              'text-sm leading-5 font-semibold tracking-[-0.01em] tabular-nums truncate',
              projectedStyle.headingTextClass,
            )}
          >
            {projectedHeading}
          </h2>
          {separateCurrentCash && renderCompactHorizonControls()}
        </div>
        <p
          className={cn(
            'text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08] tabular-nums',
            projectedStyle.amountTextClass,
          )}
        >
          {formatCurrency(projection.projectedCash, baseCurrency)}
        </p>
      </div>

      {renderFlowSummaryStrip('bg-white/72', true)}
    </div>
  );

  const renderCollapsibleBreakdown = (
    direction: 'down' | 'up',
    bridgeNode: React.ReactNode,
  ) => {
    const isDown = direction === 'down';

    return (
      <div
        ref={breakdownDrawer.clipRef}
        id={breakdownPanelId}
        aria-hidden={!isBreakdownOpen}
        inert={!isBreakdownOpen}
        className={cn(
          'relative z-10 overflow-hidden flex flex-col',
          isDown ? 'justify-end' : 'justify-start',
          isDrawerActive
            ? isDown
              ? '-mt-6'
              : '-mb-6'
            : 'mt-0 mb-0',
          !isBreakdownOpen && 'pointer-events-none',
        )}
      >
        <div
          className={cn(
            'flex flex-col min-h-full shrink-0',
            isDown ? 'pt-[23px]' : 'pb-[23px]',
          )}
        >
          {isDown ? (
            <>
              {bridgeNode}
              <div ref={breakdownDrawer.cardRef} className="shrink-0">
                {equationSegment}
              </div>
            </>
          ) : (
            <>
              <div ref={breakdownDrawer.cardRef} className="shrink-0">
                {equationSegment}
              </div>
              {bridgeNode}
            </>
          )}
        </div>
      </div>
    );
  };

  if (separateCurrentCash) {
    return (
      <section aria-label="Forecast pipeline" className="flex flex-col">
        {layout === 'math-flow' ? (
          <>
            {renderCollapsibleBreakdown(
              'up',
              <ConcaveBridge
                topColor={SURFACE_STONE}
                bottomColor={projectedSurface}
                label="= Projected"
                impulseKey={impulse?.id}
                impulseColor={impulse?.color}
                impulseDirection="up"
                elastic
                elasticAttach="bottom"
              />,
            )}
            {projectedCashSegment}
          </>
        ) : (
          <>
            {projectedCashSegment}
            {renderCollapsibleBreakdown(
              'down',
              <ConcaveBridge
                topColor={projectedSurface}
                bottomColor={SURFACE_STONE}
                impulseKey={impulse?.id}
                impulseColor={impulse?.color}
                impulseDirection="down"
                elastic
                elasticAttach="top"
              />,
            )}
          </>
        )}
      </section>
    );
  }

  if (layout === 'split-top') {
    return (
      <section aria-label="Cash position and forecast pipeline" className="flex flex-col">
        {/* Top Split Row: Left Current Cash ↔ Right Projected Cash */}
        <div className="flex flex-col sm:flex-row items-stretch">
          <div
            className="flex-1 min-w-0 sm:min-h-[116px] rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-3"
            style={{ backgroundColor: SURFACE_SKY }}
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-sky-900">
                Today, you have
              </h2>
              <p className="text-2xl sm:text-[28px] font-semibold tracking-[-0.03em] leading-[1.1] tabular-nums text-foreground">
                {formatCurrency(projection.currentCash, baseCurrency)}
              </p>
            </div>
            {projection.totalInvestments > 0 && (
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/75 px-2.5 py-0.5 text-xs font-medium text-foreground/80 tabular-nums">
                <span className="h-2 w-2 rounded-full bg-amber-600 shrink-0" aria-hidden="true" />
                <span>Invested {formatCurrency(projection.totalInvestments, baseCurrency)}</span>
              </span>
            )}
          </div>

          <HorizontalConcaveBridge leftColor={SURFACE_SKY} rightColor={projectedSurface} />
          <div className="sm:hidden">
            <ConcaveBridge
              topColor={SURFACE_SKY}
              bottomColor={projectedSurface}
              label={`Forecast · ${shortHorizonLabel}`}
            />
          </div>

          <div
            className="flex-[1.15] min-w-0 sm:min-h-[116px] rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-2"
            style={{ backgroundColor: projectedSurface }}
          >
            <div className="space-y-1">
              <h2
                className={cn(
                  'text-sm font-semibold tracking-[-0.01em] tabular-nums',
                  projectedStyle.headingTextClass,
                )}
              >
                {projectedHeading}
              </h2>
              <p
                className={cn(
                  'text-2xl sm:text-[28px] font-semibold tracking-[-0.03em] leading-[1.1] tabular-nums',
                  projectedStyle.amountTextClass,
                )}
              >
                {formatCurrency(projection.projectedCash, baseCurrency)}
              </p>
            </div>
          </div>
        </div>

        {/* Vertical Concave Bridge aligned strictly beneath Projected Cash (top-right) */}
        <div className="flex w-full">
          <div className="hidden sm:block flex-1" aria-hidden="true" />
          <div className="hidden sm:block w-[24px] shrink-0" aria-hidden="true" />
          <div className="w-full sm:flex-[1.15] flex justify-center">
            <ConcaveBridge
              topColor={projectedSurface}
              bottomColor={SURFACE_STONE}
              impulseKey={impulse?.id}
              impulseColor={impulse?.color}
              impulseDirection="down"
            />
          </div>
        </div>

        {/* Bottom: Cash Flow Equation with Horizon Controls & Flow Summary */}
        {equationSegment}
      </section>
    );
  }

  return (
    <section aria-label="Cash position and forecast pipeline" className="flex flex-col">
      {currentCashSegment}

      {layout === 'math-flow' ? (
        <>
          <ConcaveControlBridge
            topColor={SURFACE_SKY}
            bottomColor={isBreakdownOpen ? SURFACE_STONE : projectedSurface}
          >
            {renderHorizonControls()}
          </ConcaveControlBridge>
          {renderCollapsibleBreakdown(
            'up',
            <ConcaveBridge
              topColor={SURFACE_STONE}
              bottomColor={projectedSurface}
              label="= Projected"
              impulseKey={impulse?.id}
              impulseColor={impulse?.color}
              impulseDirection="up"
              elastic
              elasticAttach="bottom"
            />,
          )}
          {projectedCashSegment}
        </>
      ) : (
        <>
          <ConcaveControlBridge topColor={SURFACE_SKY} bottomColor={projectedSurface}>
            {renderHorizonControls()}
          </ConcaveControlBridge>
          {projectedCashSegment}
          {renderCollapsibleBreakdown(
            'down',
            <ConcaveBridge
              topColor={projectedSurface}
              bottomColor={SURFACE_STONE}
              impulseKey={impulse?.id}
              impulseColor={impulse?.color}
              impulseDirection="down"
              elastic
              elasticAttach="top"
            />,
          )}
        </>
      )}
    </section>
  );
}
