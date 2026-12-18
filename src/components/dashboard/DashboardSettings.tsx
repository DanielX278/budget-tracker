import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import type { ReviewLayout } from '@/lib/review-reasons';
import {
  useProjectedColorMode,
  type ProjectedColorMode,
} from '@/lib/projected-color';

interface DashboardSettingsProps {
  separateCurrentCash: boolean;
  onSeparateCurrentCashChange: (separate: boolean) => void;
  forecastLayout: 'math-flow' | 'result-first' | 'split-top';
  onForecastLayoutChange: (layout: 'math-flow' | 'result-first' | 'split-top') => void;
  reviewLayout: ReviewLayout;
  onReviewLayoutChange: (layout: ReviewLayout) => void;
}

export function DashboardSettings({
  separateCurrentCash,
  onSeparateCurrentCashChange,
  forecastLayout,
  onForecastLayoutChange,
  reviewLayout,
  onReviewLayoutChange,
}: DashboardSettingsProps) {
  const [open, setOpen] = useState(false);
  const [projectedColorMode, setProjectedColorMode] = useProjectedColorMode();

  const effectiveSeparatedLayout: 'result-first' | 'math-flow' =
    forecastLayout === 'math-flow' ? 'math-flow' : 'result-first';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Dashboard settings"
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-medium text-foreground/80 hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Customize</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-2xl p-4 space-y-4">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-foreground">Dashboard settings</p>
          <p className="text-xs text-muted-foreground">
            Adjust how overview cards and forecast blocks are arranged.
          </p>
        </div>

        {/* Separate Current Cash */}
        <div className="flex items-start justify-between gap-3 pt-3 border-t border-border/60">
          <div className="min-w-0 space-y-0.5">
            <Label
              htmlFor="dashboard-separate-current-cash"
              className="text-xs font-semibold text-foreground cursor-pointer block"
            >
              Separate Current Cash
            </Label>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Move Today&apos;s cash to the left column and place the horizon selector inside Projected Cash.
            </p>
          </div>
          <Switch
            id="dashboard-separate-current-cash"
            size="sm"
            checked={separateCurrentCash}
            onCheckedChange={onSeparateCurrentCashChange}
            className="mt-0.5 shrink-0"
          />
        </div>

        {/* Forecast layout */}
        <div className="space-y-2 pt-3 border-t border-border/60">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">Forecast layout</p>
            <p className="text-xs text-muted-foreground">
              {separateCurrentCash
                ? 'Order of Projected Cash and Cash Flow Breakdown.'
                : 'How Current Cash, Projected Cash, and Breakdown connect.'}
            </p>
          </div>
          {separateCurrentCash ? (
            <SegmentedControl
              ariaLabel="Forecast layout"
              size="xs"
              fullWidth
              value={effectiveSeparatedLayout}
              onValueChange={onForecastLayoutChange}
              options={[
                { value: 'result-first', label: 'Result First' },
                { value: 'math-flow', label: 'Equation Flow' },
              ]}
            />
          ) : (
            <SegmentedControl
              ariaLabel="Forecast layout"
              size="xs"
              fullWidth
              value={forecastLayout}
              onValueChange={onForecastLayoutChange}
              options={[
                { value: 'math-flow', label: 'Equation' },
                { value: 'result-first', label: 'Result First' },
                { value: 'split-top', label: 'Split Top' },
              ]}
            />
          )}
        </div>

        {/* Projected cash colors */}
        <div className="space-y-2 pt-3 border-t border-border/60">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-foreground">Projected cash colors</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {projectedColorMode === 'three-tone'
                ? 'Green above current, orange between 0 and current, red below 0.'
                : projectedColorMode === 'zero-threshold'
                  ? 'Green above 0, red below 0.'
                  : 'Green when future is higher than current, red when lower.'}
            </p>
          </div>
          <SegmentedControl<ProjectedColorMode>
            ariaLabel="Projected cash colors"
            size="xs"
            fullWidth
            value={projectedColorMode}
            onValueChange={setProjectedColorMode}
            options={[
              { value: 'three-tone', label: '3 colors' },
              { value: 'zero-threshold', label: 'vs 0' },
              { value: 'vs-current', label: 'vs Current' },
            ]}
          />
        </div>

        {/* Needs Review layout */}
        <div className="space-y-2 pt-3 border-t border-border/60">
          <p className="text-xs font-semibold text-foreground">Needs Review</p>
          <SegmentedControl
            ariaLabel="Needs Review layout"
            size="xs"
            fullWidth
            value={reviewLayout}
            onValueChange={onReviewLayoutChange}
            options={[
              { value: 'grouped', label: 'Grouped' },
              { value: 'flat', label: 'Flat list' },
            ]}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
