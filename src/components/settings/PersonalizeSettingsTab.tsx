import { useMemo } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere, type AtmospherePreference } from '@/contexts/AtmosphereContext';
import { FLUX_PALETTES, FLUX_PALETTE_IDS } from '@/lib/oklab';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import { getDisplayRateInfo, getReferenceCurrency } from '@/lib/currency-service';
import {
  useProjectedColorMode,
  type ProjectedColorMode,
} from '@/lib/projected-color';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface PersonalizeSettingsTabProps {
  onSaved: () => void;
}

const AUTO_TONE_LABELS: Record<string, string> = {
  ocean: 'Ocean',
  surplus: 'Forest',
  triage: 'Sunset',
  alert: 'Ember',
  wishlist: 'Iris',
  vault: 'Lagoon',
};

export function PersonalizeSettingsTab({ onSaved }: PersonalizeSettingsTabProps) {
  const {
    baseCurrency,
    setBaseCurrency,
    currencyMode,
    setCurrencyMode,
    currencyDisplayMode,
    setCurrencyDisplayMode,
    ratesVersion,
    transactionsLayout,
    setTransactionsLayout,
  } = useData();
  const { preference, setPreference, activePalette, autoTone, triggerBloom } = useAtmosphere();
  const [projectedColorMode, setProjectedColorMode] = useProjectedColorMode();

  const refCurrency = getReferenceCurrency(baseCurrency);
  const rateInfo = useMemo(
    () => getDisplayRateInfo(refCurrency, baseCurrency),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refCurrency, baseCurrency, currencyMode, ratesVersion],
  );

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
      {/* 1. Atmosphere & Palette */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Atmosphere &amp; palette
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Match the app&apos;s colors to your financial health automatically, or choose a color theme you like.
          </p>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
          role="radiogroup"
          aria-label="Atmosphere and palette"
        >
          {/* Automatic option */}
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
              <span className="text-[13px] font-semibold text-foreground">
                Automatic
              </span>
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
              Adapts automatically — currently using {AUTO_TONE_LABELS[autoTone] ?? FLUX_PALETTES[activePalette].label}.
            </p>
          </button>

          {/* 5 Fixed Palettes */}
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

      {/* 2. Currency & Exchange Rates */}
      <section className="space-y-4 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Currency &amp; exchange rates
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Totals, charts, and forecasts automatically convert other currencies into your main currency.
          </p>
        </div>

        <div className="rounded-3xl bg-[#F4F3EF] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <Label htmlFor="settings-base-currency" className="text-sm font-semibold text-foreground">
              Main currency
            </Label>
            <div className="w-full sm:w-64">
              <Select
                value={baseCurrency}
                onValueChange={(v) => {
                  setBaseCurrency(v as Currency);
                  onSaved();
                }}
              >
                <SelectTrigger
                  id="settings-base-currency"
                  className="h-10 text-sm rounded-xl bg-white border-0"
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

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
            <span className="text-sm font-semibold text-foreground">Currency style</span>
            <SegmentedControl
              ariaLabel="Currency style"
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

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
            <div className="space-y-1">
              <span className="text-sm font-semibold text-foreground block">Exchange rates</span>
              {refCurrency !== baseCurrency && (
                <span
                  className={cn(
                    'text-xs font-medium tabular-nums block',
                    rateInfo.source === 'fallback'
                      ? 'text-amber-800'
                      : rateInfo.source === 'live'
                        ? 'text-emerald-800'
                        : 'text-foreground/75',
                  )}
                >
                  {rateInfo.source === 'loading' ? (
                    'Updating live rate…'
                  ) : rateInfo.source === 'live' ? (
                    <>
                      Live rate:{' '}
                      <span className="font-mono">
                        1 {refCurrency} = {rateInfo.rate} {baseCurrency}
                      </span>
                    </>
                  ) : rateInfo.source === 'fallback' ? (
                    <>
                      Live rates unreachable — using fixed rate (
                      <span className="font-mono">
                        1 {refCurrency} = {rateInfo.rate} {baseCurrency}
                      </span>
                      )
                    </>
                  ) : (
                    <>
                      Fixed offline rate:{' '}
                      <span className="font-mono">
                        1 {refCurrency} = {rateInfo.rate} {baseCurrency}
                      </span>
                    </>
                  )}
                </span>
              )}
            </div>
            <SegmentedControl
              ariaLabel="Exchange rates"
              value={currencyMode}
              onValueChange={(next) => {
                setCurrencyMode(next);
                onSaved();
              }}
              options={[
                { value: 'live', label: 'Live daily' },
                { value: 'hardcoded', label: 'Fixed offline' },
              ]}
            />
          </div>
        </div>
      </section>

      {/* 3. Display & Views */}
      <section className="space-y-4 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Display &amp; views
          </h3>
        </div>

        <div className="rounded-3xl bg-[#F4F3EF] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-sm">
              <span className="text-sm font-semibold text-foreground block">Transactions list</span>
              <span className="text-xs text-muted-foreground leading-relaxed block">
                View your spending grouped by day, or switch to a traditional spreadsheet-style table.
              </span>
            </div>
            <SegmentedControl
              ariaLabel="Transactions list layout"
              value={transactionsLayout}
              onValueChange={(next) => {
                setTransactionsLayout(next);
                toast.success(next === 'table' ? 'Switched to Table view' : 'Switched to Daily feed');
                onSaved();
              }}
              options={[
                { value: 'feed', label: 'Daily feed' },
                { value: 'table', label: 'Table' },
              ]}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
            <div className="space-y-0.5 max-w-sm">
              <span className="text-sm font-semibold text-foreground block">Projected cash colors</span>
              <span className="text-xs text-muted-foreground leading-relaxed block">
                {projectedColorMode === 'three-tone'
                  ? 'Shows green when your balance is growing, amber when it\'s dipping but still positive, and red if you\'re projected to go below zero.'
                  : projectedColorMode === 'zero-threshold'
                    ? 'Shows green as long as your projected balance stays above zero, and red if it drops below zero.'
                    : 'Shows green when you\'re projected to end up with more cash than today, and red if you\'ll have less.'}
              </span>
            </div>
            <SegmentedControl<ProjectedColorMode>
              ariaLabel="Projected cash colors"
              value={projectedColorMode}
              onValueChange={(next) => {
                setProjectedColorMode(next);
                onSaved();
              }}
              options={[
                { value: 'three-tone', label: '3 colors' },
                { value: 'zero-threshold', label: 'Above / below 0' },
                { value: 'vs-current', label: 'vs. today' },
              ]}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
