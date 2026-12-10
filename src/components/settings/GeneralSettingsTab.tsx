import { PlayCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES, type Currency } from '@/lib/types';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface GeneralSettingsTabProps {
  onSaved: () => void;
  onOpenOnboarding: () => void;
}

export function GeneralSettingsTab({
  onSaved,
  onOpenOnboarding,
}: GeneralSettingsTabProps) {
  const {
    baseCurrency,
    setBaseCurrency,
    currencyMode,
    setCurrencyMode,
    projectCategoriesEnabled,
    setProjectCategoriesEnabled,
    transactionsLayout,
    setTransactionsLayout,
  } = useData();

  return (
    <div className="space-y-8">
      {/* Base Currency */}
      <section className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="settings-base-currency" className="text-[16px] font-semibold text-foreground">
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
            <SelectTrigger id="settings-base-currency" className="h-10 text-[15px]">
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

      {/* Exchange Rate Mode */}
      <section className="space-y-3 pt-6 border-t border-border/60">
        <div className="space-y-1">
          <p className="text-[16px] font-semibold text-foreground">Exchange rates</p>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Live rates fetch daily ECB rates when online and fall back cleanly offline.
          </p>
        </div>
        <div>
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
        </div>
      </section>

      {/* Transactions View Style */}
      <section className="space-y-3 pt-6 border-t border-border/60">
        <div className="space-y-1">
          <p className="text-[16px] font-semibold text-foreground">Transactions layout</p>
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

      {/* Project & Estimate Categories */}
      <section className="pt-6 border-t border-border/60">
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1 max-w-xl">
            <Label
              htmlFor="settings-project-categories"
              className="text-[16px] font-semibold text-foreground cursor-pointer"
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

      {/* Setup Wizard Strip */}
      <section className="rounded-2xl bg-emerald-500/[0.08] dark:bg-emerald-400/[0.09] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[16px] font-semibold text-foreground">Welcome wizard &amp; sample data</p>
          <p className="text-[15px] leading-relaxed text-foreground/75">
            Re-run the 3-step setup anytime to add starter accounts or try realistic sample numbers.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={onOpenOnboarding}
          className="gap-2 shrink-0"
        >
          <PlayCircle className="h-4 w-4" />
          Open Setup Wizard
        </Button>
      </section>
    </div>
  );
}
