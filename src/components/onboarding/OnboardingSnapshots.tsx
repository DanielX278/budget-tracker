import { useState } from 'react';
import { Check, Eye, EyeOff, FolderSync, ShieldCheck, Smartphone } from 'lucide-react';
import type { Account, Currency } from '@/lib/types';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { cn } from '@/lib/utils';

interface VaultCurrencySnapshotProps {
  baseCurrency: Currency;
  refCurrency: Currency;
  displayRate: string;
}

export function VaultCurrencySnapshot({
  baseCurrency,
  refCurrency,
  displayRate,
}: VaultCurrencySnapshotProps) {
  const sampleForeign = 450;
  const convertedForeign = convertCurrency(sampleForeign, refCurrency, baseCurrency);

  return (
    <div className="rounded-3xl bg-white/92 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-14px_rgba(22,24,29,0.10)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800 bg-[#E6FAF6] rounded-full px-3 py-1">
          <span className="h-2 w-2 rounded-full bg-teal-700" aria-hidden="true" />
          <span>Local SQLite · Stored on this device</span>
        </div>
        <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
          1 {refCurrency} = {displayRate} {baseCurrency}
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F3EF] px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-foreground truncate">Primary base currency</p>
            <p className="text-xs text-muted-foreground">Dashboards, budgets, and forecasts</p>
          </div>
          <span className="font-mono text-[13px] font-semibold text-sky-800 bg-[#E8F4FD] rounded-full px-3 py-1 shrink-0">
            {baseCurrency}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4F3EF]/70 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-foreground truncate">
              Foreign account example
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatCurrency(sampleForeign, refCurrency)} converted live
            </p>
          </div>
          <span className="text-[13px] font-semibold tabular-nums text-foreground shrink-0">
            {formatCurrency(convertedForeign, baseCurrency)}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-700 shrink-0" />
          Zero cloud accounts required
        </span>
        <span className="font-mono text-xs text-foreground/75">JSON · SQLite · CSV</span>
      </div>
    </div>
  );
}

interface RunwayBridgeSnapshotProps {
  baseCurrency: Currency;
  accounts: Account[];
  draftName?: string;
  draftCurrency?: Currency;
  draftBalance?: number | null;
}

export function RunwayBridgeSnapshot({
  baseCurrency,
  accounts,
  draftName,
  draftCurrency,
  draftBalance,
}: RunwayBridgeSnapshotProps) {
  const hasRealAccounts = accounts.length > 0;
  const hasValidDraft = !hasRealAccounts && Boolean(draftName?.trim()) && typeof draftBalance === 'number' && !Number.isNaN(draftBalance);

  const realTotal = accounts.reduce(
    (sum, acc) => sum + convertCurrency(acc.balance, acc.currency, baseCurrency),
    0,
  );
  const startingCash = hasRealAccounts
    ? realTotal
    : hasValidDraft && draftCurrency && draftBalance !== null && draftBalance !== undefined
      ? convertCurrency(draftBalance, draftCurrency, baseCurrency)
      : 3250;

  const sampleIncoming = 4200;
  const sampleCommitments = 2350;
  const projectedCash = startingCash + sampleIncoming - sampleCommitments;
  const netDelta = projectedCash - startingCash;

  const maxBar = Math.max(Math.abs(startingCash), Math.abs(projectedCash), sampleIncoming, 1);
  const startWidth = Math.max(12, Math.min(100, Math.round((Math.abs(startingCash) / maxBar) * 100)));
  const projWidth = Math.max(12, Math.min(100, Math.round((Math.abs(projectedCash) / maxBar) * 100)));

  return (
    <div className="rounded-3xl bg-white/92 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-14px_rgba(22,24,29,0.10)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-foreground">
          {hasRealAccounts ? 'Your starting liquidity' : 'Runway bridge preview'}
        </span>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums',
            hasRealAccounts
              ? 'bg-[#E7F8F0] text-emerald-800'
              : 'bg-[#F4F3EF] text-muted-foreground',
          )}
        >
          {hasRealAccounts
            ? `${accounts.length} account${accounts.length === 1 ? '' : 's'} live`
            : hasValidDraft
              ? 'Draft preview'
              : 'Illustrative numbers'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3 space-y-1">
          <span className="block text-xs text-muted-foreground">Starting cash</span>
          <span className="block text-lg sm:text-xl font-bold tabular-nums tracking-[-0.025em] text-foreground">
            {formatCurrency(startingCash, baseCurrency)}
          </span>
        </div>
        <div
          className={cn(
            'rounded-2xl px-4 py-3 space-y-1',
            projectedCash >= 0 ? 'bg-[#E7F8F0]' : 'bg-[#FFEBEF]',
          )}
        >
          <span className="block text-xs text-foreground/75">Projected (1mo)</span>
          <span
            className={cn(
              'block text-lg sm:text-xl font-bold tabular-nums tracking-[-0.025em]',
              projectedCash >= 0 ? 'text-emerald-800' : 'text-rose-800',
            )}
          >
            {formatCurrency(projectedCash, baseCurrency)}
          </span>
        </div>
      </div>

      {/* Proportional bridge bars */}
      <div className="space-y-2 pt-0.5">
        <div className="flex items-center gap-2.5">
          <span className="w-16 text-xs font-medium text-muted-foreground shrink-0">Now</span>
          <div className="flex-1 h-2.5 rounded-full bg-[#F4F3EF] overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-700 transition-[width] duration-300 ease-out"
              style={{ width: `${startWidth}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="w-16 text-xs font-medium text-muted-foreground shrink-0">Projected</span>
          <div className="flex-1 h-2.5 rounded-full bg-[#F4F3EF] overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-300 ease-out',
                projectedCash >= 0 ? 'bg-emerald-700' : 'bg-rose-700',
              )}
              style={{ width: `${projWidth}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/45 text-xs">
        <span className="text-muted-foreground tabular-nums">
          +{formatCurrency(sampleIncoming, baseCurrency)} planned · -{formatCurrency(sampleCommitments, baseCurrency)} bills
        </span>
        <span className="font-semibold tabular-nums text-emerald-800">
          +{formatCurrency(netDelta, baseCurrency)}
        </span>
      </div>

      {hasRealAccounts && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {accounts.slice(0, 4).map((acc) => (
            <span
              key={acc.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F3EF] px-2.5 py-1 text-xs font-medium text-foreground tabular-nums"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" aria-hidden="true" />
              <span>{acc.name}</span>
              <span className="text-muted-foreground">{formatCurrency(acc.balance, acc.currency)}</span>
            </span>
          ))}
          {accounts.length > 4 && (
            <span className="inline-flex items-center rounded-full bg-[#F4F3EF] px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
              +{accounts.length - 4} more
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface RunwayCadenceSnapshotProps {
  baseCurrency: Currency;
  startingCash: number;
  hasRealAccounts: boolean;
  onInteract?: () => void;
}

const PREVIEW_HORIZONS = [1, 3, 6, 12] as const;

export function RunwayCadenceSnapshot({
  baseCurrency,
  startingCash,
  hasRealAccounts,
  onInteract,
}: RunwayCadenceSnapshotProps) {
  const [months, setMonths] = useState<(typeof PREVIEW_HORIZONS)[number]>(3);

  const baseline = hasRealAccounts ? startingCash : 3250;
  const monthlySalary = 4200;
  const monthlyFixed = 1680;
  const monthlyEstimate = 620;
  const daysElapsed = 14;
  const daysInMonth = 30;
  const remainingCurrentMonthEstimate = Math.round(monthlyEstimate * ((daysInMonth - daysElapsed) / daysInMonth));

  const incomingTotal = monthlySalary * months;
  const recurringOutTotal = monthlyFixed * months;
  const estimateOutTotal = remainingCurrentMonthEstimate + monthlyEstimate * Math.max(0, months - 1);
  const projected = baseline + incomingTotal - recurringOutTotal - estimateOutTotal;

  return (
    <div className="rounded-3xl bg-white/92 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-14px_rgba(22,24,29,0.10)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-foreground">
          Interactive horizon forecast
        </span>
        <div
          role="group"
          aria-label="Preview forecast horizon"
          className="inline-flex items-center gap-0.5 rounded-full bg-[#F4F3EF] p-1"
        >
          {PREVIEW_HORIZONS.map((m) => {
            const active = months === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMonths(m);
                  onInteract?.();
                }}
                aria-pressed={active}
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer',
                  active
                    ? 'bg-white text-foreground shadow-[0_1px_3px_rgba(22,24,29,0.10)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {m}mo
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-[#E7F8F0] px-4 py-3.5 flex items-baseline justify-between gap-3">
        <div>
          <span className="block text-xs font-medium text-foreground/75">
            Projected in {months} {months === 1 ? 'month' : 'months'}
          </span>
          <span className="text-xs text-foreground/75">
            {hasRealAccounts ? 'Using your starting balance' : 'Sample baseline'}
          </span>
        </div>
        <span className="text-xl sm:text-2xl font-bold tabular-nums tracking-[-0.03em] text-emerald-800">
          {formatCurrency(projected, baseCurrency)}
        </span>
      </div>

      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F3EF]/85 px-3.5 py-2.5">
          <span className="font-medium text-foreground">Recurring salary ({months}×)</span>
          <span className="font-semibold tabular-nums text-emerald-800">
            +{formatCurrency(incomingTotal, baseCurrency)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F3EF]/85 px-3.5 py-2.5">
          <span className="font-medium text-foreground">Rent &amp; bills ({months}×)</span>
          <span className="font-semibold tabular-nums text-foreground">
            -{formatCurrency(recurringOutTotal, baseCurrency)}
          </span>
        </div>

        <div className="rounded-xl bg-[#E8F4FD]/85 px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">Daily groceries estimate</span>
            <span className="font-semibold tabular-nums text-sky-800">
              -{formatCurrency(estimateOutTotal, baseCurrency)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-white/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-700"
                style={{ width: `${Math.round((daysElapsed / daysInMonth) * 100)}%` }}
              />
            </div>
            <span className="text-xs text-foreground/75 tabular-nums shrink-0">
              Day {daysElapsed}/{daysInMonth} prorated
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface EnvelopeTriageSnapshotProps {
  baseCurrency: Currency;
  onInteract?: () => void;
}

export function EnvelopeTriageSnapshot({
  baseCurrency,
  onInteract,
}: EnvelopeTriageSnapshotProps) {
  const [overBudget, setOverBudget] = useState(false);
  const [mergedReceipt, setMergedReceipt] = useState(false);

  const flightsBudget = 600;
  const flightsSpent = overBudget ? 680 : 480;
  const bufferTotal = 120;
  const overdraftAbsorbed = Math.max(0, flightsSpent - flightsBudget);
  const bufferPct = Math.min(100, Math.round((overdraftAbsorbed / bufferTotal) * 100));

  return (
    <div className="rounded-3xl bg-white/92 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-14px_rgba(22,24,29,0.10)]">
      {/* Project Envelope Preview */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-violet-700" aria-hidden="true" />
            <span className="text-[13px] font-semibold text-foreground">Summer Trip Envelope</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setOverBudget((prev) => !prev);
              onInteract?.();
            }}
            className="rounded-full bg-[#F3EEFF] px-3 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 transition-colors cursor-pointer"
          >
            {overBudget ? 'Reset to on-budget' : 'Test +80 overrun'}
          </button>
        </div>

        <div className="rounded-2xl bg-[#F4F3EF] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">Flights estimate</span>
            <span
              className={cn(
                'font-semibold tabular-nums',
                overBudget ? 'text-amber-800' : 'text-foreground',
              )}
            >
              {formatCurrency(flightsSpent, baseCurrency)} / {formatCurrency(flightsBudget, baseCurrency)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-white overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-[width,background-color] duration-300',
                overBudget ? 'bg-amber-700' : 'bg-emerald-700',
              )}
              style={{ width: `${Math.min(100, Math.round((flightsSpent / flightsBudget) * 100))}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-muted-foreground">10% Emergency buffer</span>
            <span className="font-semibold tabular-nums text-amber-800">
              {overdraftAbsorbed > 0
                ? `${formatCurrency(overdraftAbsorbed, baseCurrency)} absorbed`
                : `${formatCurrency(bufferTotal, baseCurrency)} intact`}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-white overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-600 transition-[width] duration-300"
              style={{ width: `${bufferPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Smart Match Triage Preview */}
      <div
        className={cn(
          'rounded-2xl px-4 py-3 flex items-center justify-between gap-3 transition-colors duration-200',
          mergedReceipt ? 'bg-[#E7F8F0]' : 'bg-[#FEF5E4]',
        )}
      >
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold text-foreground truncate">
            {mergedReceipt
              ? 'Receipt matched to Summer Trip › Flights'
              : 'Smart Match · Airline receipt detected'}
          </p>
          <p className="text-xs text-foreground/75 tabular-nums truncate">
            {mergedReceipt
              ? `${formatCurrency(340, baseCurrency)} settled cleanly with zero double-count`
              : `${formatCurrency(340, baseCurrency)} matches planned Flights estimate`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMergedReceipt((prev) => !prev);
            onInteract?.();
          }}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold shrink-0 transition-colors cursor-pointer',
            mergedReceipt
              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
              : 'bg-[#16181D] text-white hover:bg-[#292D36]',
          )}
        >
          {mergedReceipt ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Merged</span>
            </>
          ) : (
            <span>Merge</span>
          )}
        </button>
      </div>
    </div>
  );
}

interface CaptureSyncSnapshotProps {
  baseCurrency: Currency;
  currentCash: number;
  onInteract?: () => void;
}

export function CaptureSyncSnapshot({
  baseCurrency,
  currentCash,
  onInteract,
}: CaptureSyncSnapshotProps) {
  const [masked, setMasked] = useState(true);
  const displayBalance = currentCash !== 0 ? currentCash : 3250;

  return (
    <div className="rounded-3xl bg-white/92 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-14px_rgba(22,24,29,0.10)]">
      {/* Mini Mobile Quick Capture Preview */}
      <div className="rounded-2xl bg-[#F4F3EF] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-sky-800 shrink-0" />
            <span className="text-[13px] font-semibold text-foreground">Mobile Quick Capture</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F8F0] px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" aria-hidden="true" />
            P2P Live
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-white px-3.5 py-2.5">
          <div>
            <span className="block text-xs text-muted-foreground">Available balance</span>
            <span className="text-[15px] font-bold tabular-nums text-foreground">
              {masked ? `${baseCurrency} •••••` : formatCurrency(displayBalance, baseCurrency)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setMasked((prev) => !prev);
              onInteract?.();
            }}
            aria-label={masked ? 'Reveal preview balance' : 'Mask preview balance'}
            className="inline-flex items-center gap-1 rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] px-2.5 py-1 text-xs font-semibold text-foreground transition-colors cursor-pointer"
          >
            {masked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{masked ? 'Show' : 'Mask'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground px-1">
          <span>Quick entry: Coffee · {formatCurrency(4.8, baseCurrency)}</span>
          <span className="font-medium text-sky-800">Sent in &lt;3s</span>
        </div>
      </div>

      {/* Local Disk Vault Strip */}
      <div className="rounded-2xl bg-[#E6FAF6] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderSync className="h-4 w-4 text-teal-800 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground truncate">Synced Disk Vault folder</p>
            <p className="text-xs text-foreground/75 truncate">
              Syncs <code className="font-mono">budget.sqlite</code> across iCloud, Drive, or Syncthing
            </p>
          </div>
        </div>
        <span className="font-mono text-xs font-semibold text-teal-800 shrink-0">Optional</span>
      </div>
    </div>
  );
}
