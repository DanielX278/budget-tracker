import { Check, PlayCircle, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere, type AtmospherePreference } from '@/contexts/AtmosphereContext';
import { FLUX_PALETTES, FLUX_PALETTE_IDS } from '@/lib/oklab';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import { getDisplayRate, getReferenceCurrency } from '@/lib/currency-service';
import type { ReviewRulesConfig } from '@/lib/review-reasons';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface GeneralSettingsTabProps {
  onSaved: () => void;
  onOpenOnboarding: () => void;
}

const AUTO_TONE_LABELS: Record<string, string> = {
  ocean: 'Ocean (Neutral Liquidity)',
  surplus: 'Forest (Healthy Surplus)',
  triage: 'Sunset (Needs Review)',
  alert: 'Ember (Negative Runway)',
  wishlist: 'Iris (Wishlist)',
  vault: 'Lagoon (Vault)',
};

export function GeneralSettingsTab({
  onSaved,
  onOpenOnboarding,
}: GeneralSettingsTabProps) {
  const {
    baseCurrency,
    setBaseCurrency,
    currencyMode,
    setCurrencyMode,
    currencyDisplayMode,
    setCurrencyDisplayMode,
    projectCategoriesEnabled,
    setProjectCategoriesEnabled,
    projectsForecastMode,
    setProjectsForecastMode,
    overbudgetHeaderStyle,
    setOverbudgetHeaderStyle,
    transactionsLayout,
    setTransactionsLayout,
    dashboardForecastLayout,
    setDashboardForecastLayout,
    dashboardSeparateCurrentCash,
    setDashboardSeparateCurrentCash,
    reviewLayout,
    setReviewLayout,
    reviewRules,
    setReviewRules,
  } = useData();
  const { preference, setPreference, activePalette, autoTone, triggerBloom } = useAtmosphere();

  const toggleReviewRule = (key: keyof ReviewRulesConfig, next: boolean) => {
    setReviewRules({ ...reviewRules, [key]: next });
    onSaved();
  };

  const handleSelectAtmosphere = (next: AtmospherePreference) => {
    setPreference(next);
    triggerBloom({
      paletteOverride: next === 'auto' ? undefined : next,
      strength: 0.75,
    });
    onSaved();
  };

  return (
    <div className="space-y-8">
      {/* Atmosphere & Flux Palette */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Atmosphere &amp; Flux Palette
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Let the app tint its kinetic Flux Knot and highlights from your live financial state, or pin one Oklab palette permanently.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Atmosphere and Flux palette">
          {/* Auto option */}
          <button
            type="button"
            role="radio"
            aria-checked={preference === 'auto'}
            onClick={() => handleSelectAtmosphere('auto')}
            className={cn(
              'group relative flex flex-col items-start gap-2.5 rounded-2xl p-4 text-left transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.985] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              preference === 'auto'
                ? 'bg-white shadow-[0_6px_22px_-8px_rgba(22,24,29,0.16)] ring-2 ring-[#16181D]'
                : 'bg-[#F4F3EF] hover:bg-[#ECEAE4]',
            )}
          >
            <div className="w-full flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-sky-700 shrink-0" aria-hidden="true" />
                <span className="text-[13px] font-semibold text-foreground">
                  Auto (Financial State)
                </span>
              </div>
              {preference === 'auto' && (
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#16181D] text-white shrink-0">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5" aria-hidden="true">
              {FLUX_PALETTES[activePalette].colors.slice(0, 4).map((hex) => (
                <span
                  key={hex}
                  className="h-4 w-4 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            <p className="text-xs leading-snug text-muted-foreground">
              Currently {AUTO_TONE_LABELS[autoTone] ?? FLUX_PALETTES[activePalette].label}
            </p>
          </button>

          {/* 5 Oklab Palettes */}
          {FLUX_PALETTE_IDS.map((paletteId) => {
            const def = FLUX_PALETTES[paletteId];
            const selected = preference === paletteId;
            return (
              <button
                key={paletteId}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleSelectAtmosphere(paletteId)}
                className={cn(
                  'group relative flex flex-col items-start gap-2.5 rounded-2xl p-4 text-left transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.985] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-white shadow-[0_6px_22px_-8px_rgba(22,24,29,0.16)] ring-2 ring-[#16181D]'
                    : 'bg-[#F4F3EF] hover:bg-[#ECEAE4]',
                )}
              >
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-foreground">{def.label}</span>
                  {selected && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#16181D] text-white shrink-0">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {def.colors.slice(0, 4).map((hex) => (
                    <span
                      key={hex}
                      className="h-4 w-4 rounded-full ring-1 ring-black/10"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                <p className="text-xs leading-snug text-muted-foreground line-clamp-2">
                  {def.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Base Currency */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <Label htmlFor="settings-base-currency" className="text-base font-semibold text-foreground">
            Base currency
          </Label>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            All dashboards, charts, and forecasts convert foreign accounts into this currency.
          </p>
        </div>
        <div className="max-w-sm">
          <Select
            value={baseCurrency}
            onValueChange={(v) => {
              setBaseCurrency(v as Currency);
              onSaved();
            }}
          >
            <SelectTrigger id="settings-base-currency" className="h-10 text-[15px] rounded-xl bg-[#F4F3EF] border-0">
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
      </section>

      {/* Currency Display */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Currency display</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Show currency symbols (€, $, £) where available, or always display 3-letter ISO codes.
          </p>
        </div>
        <div>
          <SegmentedControl
            ariaLabel="Currency display"
            value={currencyDisplayMode}
            onValueChange={(next) => {
              setCurrencyDisplayMode(next);
              onSaved();
            }}
            options={[
              { value: 'symbol', label: 'Symbols (€ 12.50)' },
              { value: 'code', label: 'Codes (EUR 12.50)' },
            ]}
          />
        </div>
      </section>

      {/* Exchange Rate Mode */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Exchange rates</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Live rates fetch daily ECB rates when online and fall back cleanly offline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            ariaLabel="Exchange rate mode"
            value={currencyMode}
            onValueChange={(next) => {
              setCurrencyMode(next);
              onSaved();
            }}
            options={[
              { value: 'live', label: 'Live Rates' },
              { value: 'hardcoded', label: 'Fixed / Offline' },
            ]}
          />
          {refCurrency !== baseCurrency && (
            <span className="font-mono text-xs font-medium text-foreground/75 tabular-nums">
              1 {refCurrency} = {getDisplayRate(refCurrency, baseCurrency)} {baseCurrency}
            </span>
          )}
        </div>
      </section>

      {/* Dashboard Forecast Flow */}
      <section className="space-y-4 pt-6 border-t border-border/45">
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-base font-semibold text-foreground">Dashboard forecast layout</p>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Choose how Current Cash, Projected Cash, and the Cash Flow Equation connect on the Dashboard.
            </p>
          </div>
          <div>
            <SegmentedControl
              ariaLabel="Dashboard forecast layout"
              value={dashboardForecastLayout}
              onValueChange={(next) => {
                setDashboardForecastLayout(next);
                const label =
                  next === 'math-flow'
                    ? 'Equation Flow'
                    : next === 'result-first'
                      ? 'Result First'
                      : 'Split Top';
                toast.success(`Switched Dashboard to ${label}`);
                onSaved();
              }}
              options={[
                { value: 'math-flow', label: 'Equation Flow' },
                { value: 'result-first', label: 'Result First' },
                { value: 'split-top', label: 'Split Top' },
              ]}
            />
          </div>
        </div>

        <div className="flex items-start justify-between gap-6 pt-2">
          <div className="space-y-0.5 max-w-xl">
            <Label
              htmlFor="settings-separate-current-cash"
              className="text-sm font-medium text-foreground cursor-pointer"
            >
              Separate Current Cash from forecast
            </Label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Move Current Cash to the left column and place a compact horizon selector at the top right of Projected Cash.
            </p>
          </div>
          <Switch
            id="settings-separate-current-cash"
            size="default"
            checked={dashboardSeparateCurrentCash}
            onCheckedChange={(next) => {
              setDashboardSeparateCurrentCash(next);
              toast.success(next ? 'Current Cash separated to left column' : 'Current Cash rejoined to forecast');
              onSaved();
            }}
            className="mt-0.5 shrink-0"
          />
        </div>
      </section>

      {/* Transactions View Style */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Transactions layout</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Choose between the date-grouped editorial feed or a classic aligned rows-and-columns ledger table.
          </p>
        </div>
        <div>
          <SegmentedControl
            ariaLabel="Transactions layout"
            value={transactionsLayout}
            onValueChange={(next) => {
              setTransactionsLayout(next);
              toast.success(next === 'table' ? 'Switched to Ledger Table view' : 'Switched to Editorial Feed view');
              onSaved();
            }}
            options={[
              { value: 'feed', label: 'Editorial Feed' },
              { value: 'table', label: 'Ledger Table' },
            ]}
          />
        </div>
      </section>

      {/* Projects Forecast Style */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Projects forecast style</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Test items in place with a live toggle switch, or move tentative ideas through a separate Ideas stage before planning them.
          </p>
        </div>
        <div>
          <SegmentedControl
            ariaLabel="Projects forecast style"
            value={projectsForecastMode}
            onValueChange={(next) => {
              setProjectsForecastMode(next);
              toast.success(
                next === 'switch'
                  ? 'Switched Projects to Live Switch mode'
                  : 'Switched Projects to 3-Stage Flow mode',
              );
              onSaved();
            }}
            options={[
              { value: 'switch', label: 'Live Switch' },
              { value: 'stages', label: '3-Stage Flow' },
            ]}
          />
        </div>
      </section>

      {/* Overbudget Header Style */}
      <section className="space-y-3 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Overbudget header display</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Show total spend over the original cap (600 / 500), or keep the bold budget on the left with the red overage beside it (500 +100).
          </p>
        </div>
        <div>
          <SegmentedControl
            ariaLabel="Overbudget header display"
            value={overbudgetHeaderStyle}
            onValueChange={(next) => {
              setOverbudgetHeaderStyle(next);
              toast.success(
                next === 'total'
                  ? 'Overbudget headers set to Total / Cap'
                  : 'Overbudget headers set to Budget + Over',
              );
              onSaved();
            }}
            options={[
              { value: 'budget-plus-over', label: 'Budget + Over' },
              { value: 'total', label: 'Total / Cap' },
            ]}
          />
        </div>
      </section>

      {/* Needs Review Preferences */}
      <section className="space-y-5 pt-6 border-t border-border/45">
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-base font-semibold text-foreground">Needs Review layout</p>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Choose whether review items are grouped by decision type or shown as one priority-sorted list.
            </p>
          </div>
          <div>
            <SegmentedControl
              ariaLabel="Needs Review layout"
              value={reviewLayout}
              onValueChange={(next) => {
                setReviewLayout(next);
                toast.success(
                  next === 'grouped'
                    ? 'Grouped Needs Review by decision'
                    : 'Switched Needs Review to a flat priority list',
                );
                onSaved();
              }}
              options={[
                { value: 'grouped', label: 'Grouped by decision' },
                { value: 'flat', label: 'Flat priority list' },
              ]}
            />
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <div className="space-y-1">
            <p className="text-[15px] font-semibold text-foreground">
              What needs review vs. auto-confirm
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Turn off any check you want auto-confirmed on import, even if details are incomplete or estimated.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F4F3EF] p-4 sm:p-5 divide-y divide-border/55">
            {(
              [
                {
                  key: 'siriCaptures',
                  label: 'Siri voice captures (%siri%)',
                  description: 'Always pause Siri inbox files and voice captures so you can verify the parsed amount.',
                },
                {
                  key: 'dueRecurringAndPlanned',
                  label: 'Due recurring & planned bills',
                  description: 'Ask whether overdue bills were paid, paid with a different amount, or skipped.',
                },
                {
                  key: 'potentialMatches',
                  label: 'Potential matches',
                  description: 'Ask before merging or linking a capture to a planned bill, recurring rule, or project item.',
                },
                {
                  key: 'uncertainProjects',
                  label: 'Uncertain project assignment',
                  description: 'Ask which project a transaction belongs to instead of auto-assigning it.',
                },
                {
                  key: 'missingAccount',
                  label: 'Missing account',
                  description: 'Flag transactions when no bank account or card could be matched.',
                },
                {
                  key: 'missingCategory',
                  label: 'Missing category',
                  description: 'Flag transactions with no detected category. Turn off to auto-confirm uncategorized items.',
                },
                {
                  key: 'otherAutomatedImports',
                  label: 'All other automated imports',
                  description: 'Also review clean Apple Pay, email, and receipt captures even when every field matched.',
                },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <Label
                    htmlFor={`settings-review-${item.key}`}
                    className="text-sm font-medium text-foreground cursor-pointer"
                  >
                    {item.label}
                  </Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
                <Switch
                  id={`settings-review-${item.key}`}
                  size="default"
                  checked={reviewRules[item.key]}
                  onCheckedChange={(next) => toggleReviewRule(item.key, next)}
                  className="mt-0.5 shrink-0"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Project & Estimate Categories */}
      <section className="pt-6 border-t border-border/45">
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1 max-w-xl">
            <Label
              htmlFor="settings-project-categories"
              className="text-base font-semibold text-foreground cursor-pointer"
            >
              Project &amp; estimate categories
            </Label>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Tag project estimates with categories for richer Analytics breakdowns and smarter expense matching. Turning this off hides them without deleting saved tags.
            </p>
          </div>
          <Switch
            id="settings-project-categories"
            size="default"
            checked={projectCategoriesEnabled}
            onCheckedChange={(next) => {
              setProjectCategoriesEnabled(next);
              toast.success(next ? 'Project categories enabled' : 'Project categories hidden');
              onSaved();
            }}
            className="mt-1"
          />
        </div>
      </section>

      {/* Setup Studio Strip */}
      <section className="rounded-3xl bg-[#E7F8F0] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-base font-semibold text-foreground">Setup studio &amp; sample data</p>
          <p className="text-[15px] leading-relaxed text-foreground/75">
            Re-run the 5-step setup studio anytime to add starter accounts or try realistic sample numbers.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={onOpenOnboarding}
          className="gap-2 shrink-0 rounded-full bg-white hover:bg-white/90 shadow-[0_1px_4px_rgba(22,24,29,0.06)]"
        >
          <PlayCircle className="h-4 w-4 text-emerald-700" />
          <span>Open Setup Studio</span>
        </Button>
      </section>
    </div>
  );
}
