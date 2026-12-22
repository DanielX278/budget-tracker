import { useState } from 'react';
import { FlaskConical, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import {
  DEFAULT_AI_MODEL,
  getEffectiveAiToken,
  hasBuiltInAiToken,
  listAIStudioModels,
} from '@/lib/categorizer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { PersistedSettingsForm } from './settingsTypes';

interface AdvancedLegacySettingsTabProps {
  form: PersistedSettingsForm;
  onUpdateField: <K extends keyof PersistedSettingsForm>(key: K, value: PersistedSettingsForm[K]) => void;
  onSaved: () => void;
  onOpenMatchSimulator: () => void;
}

export function AdvancedLegacySettingsTab({
  form,
  onUpdateField,
  onSaved,
  onOpenMatchSimulator,
}: AdvancedLegacySettingsTabProps) {
  const {
    dashboardForecastLayout,
    setDashboardForecastLayout,
    dashboardSeparateCurrentCash,
    setDashboardSeparateCurrentCash,
    projectsForecastMode,
    setProjectsForecastMode,
    overbudgetHeaderStyle,
    setOverbudgetHeaderStyle,
    reviewLayout,
    setReviewLayout,
    reviewSecondaryActionPlacement,
    setReviewSecondaryActionPlacement,
    reviewPrimaryButtonStyle,
    setReviewPrimaryButtonStyle,
    reviewPrimaryButtonIcon,
    setReviewPrimaryButtonIcon,
  } = useData();

  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const builtInKeyActive = hasBuiltInAiToken();

  const fetchAvailableModels = async () => {
    const token = getEffectiveAiToken(form.aiToken);
    if (!token) {
      toast.error('Enter a Google AI Studio API key first.');
      return;
    }
    setLoadingModels(true);
    try {
      const models = await listAIStudioModels(token);
      setAvailableModels(models);
      if (models.length > 0 && !models.includes(form.aiModel)) {
        onUpdateField('aiModel', models[0]);
      }
      toast.success(`Loaded ${models.length} compatible models`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to list models.');
    } finally {
      setLoadingModels(false);
    }
  };

  const effectiveSeparatedLayout: 'result-first' | 'math-flow' =
    dashboardForecastLayout === 'math-flow' ? 'math-flow' : 'result-first';

  return (
    <div className="space-y-6">
      <p className="text-[15px] leading-relaxed text-muted-foreground">
        Optional layout tweaks, your AI API key, and testing tools. The defaults already work well for most people.
      </p>

      {/* AI Receipt & Category Helper (Optional) */}
      <section className="rounded-3xl bg-[#F3EEFF] p-5 sm:p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-foreground inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-700" aria-hidden="true" />
              AI receipt &amp; category helper (optional)
            </h3>
            <span className="inline-flex items-center rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-semibold text-violet-800">
              {form.aiToken.trim()
                ? 'Your key is active'
                : builtInKeyActive
                  ? 'Built-in beta key'
                  : 'Offline only'}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-foreground/75">
            The app always checks your keywords and reads receipts offline first. Add your own free Google AI Studio key if you want extra help with hard-to-read receipts or unfamiliar stores.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="settings-ai-token" className="text-sm font-medium text-foreground">
              API key
            </Label>
            <Input
              id="settings-ai-token"
              type="password"
              value={form.aiToken}
              onChange={(e) => onUpdateField('aiToken', e.target.value)}
              placeholder={builtInKeyActive ? 'Using built-in key (paste yours to override)' : 'Paste your Google AI Studio key'}
              className="h-10 bg-white border-0 rounded-xl"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-ai-model" className="text-sm font-medium text-foreground">
              Model
            </Label>
            <div className="flex gap-2">
              {availableModels.length > 0 ? (
                <Select
                  value={form.aiModel}
                  onValueChange={(v) => onUpdateField('aiModel', v)}
                >
                  <SelectTrigger id="settings-ai-model" className="flex-1 h-10 bg-white border-0 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableModels.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="settings-ai-model"
                  value={form.aiModel}
                  onChange={(e) => onUpdateField('aiModel', e.target.value)}
                  placeholder={DEFAULT_AI_MODEL}
                  className="flex-1 h-10 bg-white border-0 rounded-xl font-mono text-sm"
                />
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => void fetchAvailableModels()}
                disabled={loadingModels}
                className="h-10 rounded-full bg-white hover:bg-white/90 text-foreground gap-1.5 shrink-0 px-4"
              >
                <RefreshCw className={cn('h-4 w-4', loadingModels && 'animate-spin')} />
                {loadingModels ? 'Loading…' : 'Load models'}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Dashboard Layout */}
      <section className="rounded-3xl bg-[#F4F3EF] p-5 space-y-5">
        <div className="space-y-0.5">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Dashboard layout
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Change how your current balance, projected balance, and cash flow breakdown are arranged on the home screen.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">Forecast layout</span>
          {dashboardSeparateCurrentCash ? (
            <SegmentedControl
              ariaLabel="Dashboard forecast layout"
              value={effectiveSeparatedLayout}
              onValueChange={(next) => {
                setDashboardForecastLayout(next);
                toast.success(`Switched Dashboard to ${next === 'math-flow' ? 'Equation Flow' : 'Result First'}`);
                onSaved();
              }}
              options={[
                { value: 'result-first', label: 'Result First' },
                { value: 'math-flow', label: 'Equation Flow' },
              ]}
            />
          ) : (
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
          )}
        </div>

        <div className="flex items-start justify-between gap-4 pt-4 border-t border-border/50">
          <div className="space-y-0.5 max-w-md">
            <Label
              htmlFor="settings-separate-current-cash"
              className="text-sm font-medium text-foreground cursor-pointer"
            >
              Keep current cash in its own column
            </Label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Places today&apos;s balance on the left side and moves the forecast timeframe picker into the projected balance card.
            </p>
          </div>
          <Switch
            id="settings-separate-current-cash"
            size="default"
            checked={dashboardSeparateCurrentCash}
            onCheckedChange={(next) => {
              setDashboardSeparateCurrentCash(next);
              toast.success(next ? 'Current cash moved to left column' : 'Current cash rejoined to forecast');
              onSaved();
            }}
            className="mt-0.5 shrink-0"
          />
        </div>
      </section>

      {/* Projects Layout */}
      <section className="rounded-3xl bg-[#F4F3EF] p-5 space-y-5">
        <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
          Projects layout
        </h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 max-w-xs">
            <span className="text-sm font-medium text-foreground block">Planning workflow</span>
            <span className="text-xs leading-relaxed text-muted-foreground block">
              Switch items on and off directly inside a project, or keep rough ideas in a separate stage first.
            </span>
          </div>
          <SegmentedControl
            ariaLabel="Projects planning workflow"
            value={projectsForecastMode}
            onValueChange={(next) => {
              setProjectsForecastMode(next);
              toast.success(next === 'switch' ? 'Switched to Live Switch' : 'Switched to 3-Stage Flow');
              onSaved();
            }}
            options={[
              { value: 'switch', label: 'Live Switch' },
              { value: 'stages', label: '3-Stage Flow' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
          <div className="space-y-0.5 max-w-xs">
            <span className="text-sm font-medium text-foreground block">Over-budget numbers</span>
            <span className="text-xs leading-relaxed text-muted-foreground block">
              Show your budget with the extra amount beside it (500 +100), or the total spent out of the budget (600 / 500).
            </span>
          </div>
          <SegmentedControl
            ariaLabel="Over-budget number display"
            value={overbudgetHeaderStyle}
            onValueChange={(next) => {
              setOverbudgetHeaderStyle(next);
              toast.success(next === 'total' ? 'Set to Total / Cap' : 'Set to Budget + Over');
              onSaved();
            }}
            options={[
              { value: 'budget-plus-over', label: 'Budget + Over' },
              { value: 'total', label: 'Total / Cap' },
            ]}
          />
        </div>
      </section>

      {/* Needs Review Appearance */}
      <section className="rounded-3xl bg-[#F4F3EF] p-5 space-y-5">
        <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
          Needs Review appearance
        </h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">List grouping</span>
          <SegmentedControl
            ariaLabel="Needs Review list grouping"
            value={reviewLayout}
            onValueChange={(next) => {
              setReviewLayout(next);
              toast.success(next === 'grouped' ? 'Grouped by decision' : 'Switched to one combined list');
              onSaved();
            }}
            options={[
              { value: 'grouped', label: 'Grouped' },
              { value: 'flat', label: 'One list' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
          <span className="text-sm font-medium text-foreground">Row layout</span>
          <SegmentedControl
            ariaLabel="Needs Review row layout"
            value={reviewSecondaryActionPlacement}
            onValueChange={(next) => {
              setReviewSecondaryActionPlacement(next);
              onSaved();
            }}
            options={[
              { value: 'left-hover', label: 'Left hover' },
              { value: 'right-inline', label: 'Right inline' },
              { value: 'amount-left', label: 'Amount left' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
          <span className="text-sm font-medium text-foreground">Confirm button style</span>
          <SegmentedControl
            ariaLabel="Confirm button style"
            value={reviewPrimaryButtonStyle}
            onValueChange={(next) => {
              setReviewPrimaryButtonStyle(next);
              onSaved();
            }}
            options={[
              { value: 'tinted', label: 'Tinted' },
              { value: 'outline', label: 'Outline' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border/50">
          <span className="text-sm font-medium text-foreground">Confirm button icon</span>
          <SegmentedControl
            ariaLabel="Confirm button icon"
            value={reviewPrimaryButtonIcon}
            onValueChange={(next) => {
              setReviewPrimaryButtonIcon(next);
              onSaved();
            }}
            options={[
              { value: 'check', label: 'Checkmark' },
              { value: 'question-morph', label: '? → ✓ on hover' },
            ]}
          />
        </div>
      </section>

      {/* Diagnostics */}
      <section className="pt-4 border-t border-border/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5 max-w-md">
          <h3 className="text-base font-semibold text-foreground inline-flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-foreground/75" aria-hidden="true" />
            Match &amp; Merge Simulator
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Test how imported transactions match against your planned bills, recurring expenses, and projects without changing your real data.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={onOpenMatchSimulator}
          className="rounded-full gap-2 shrink-0 bg-[#F4F3EF] hover:bg-[#ECEAE4]"
        >
          <FlaskConical className="h-4 w-4" />
          Launch simulator
        </Button>
      </section>
    </div>
  );
}
