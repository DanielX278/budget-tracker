import { useState } from 'react';
import { FlaskConical, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/lib/currency-service';
import {
  DEFAULT_AI_MODEL,
  categorizeTransactionDetailed,
  getEffectiveAiToken,
  hasBuiltInAiToken,
  listAIStudioModels,
  setKeywordMap,
} from '@/lib/categorizer';
import {
  parseTaskPayload,
  parseTaskWithAIFallback,
  type ParsedNotificationResult,
} from '@/lib/notificationParser';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { PersistedSettingsForm } from './settingsTypes';

interface PlaygroundResult {
  parsed: ParsedNotificationResult | null;
  category: string;
  source: 'keyword' | 'ai' | 'fallback';
  matchedKeyword?: string;
  modelUsed?: string;
  error?: string;
}

interface AiTestingSettingsTabProps {
  form: PersistedSettingsForm;
  keywordMap: Record<string, string>;
  onUpdateField: <K extends keyof PersistedSettingsForm>(key: K, value: PersistedSettingsForm[K]) => void;
  onOpenMatchSimulator: () => void;
}

export function AiTestingSettingsTab({
  form,
  keywordMap,
  onUpdateField,
  onOpenMatchSimulator,
}: AiTestingSettingsTabProps) {
  const { baseCurrency, accounts, categories } = useData();
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [playgroundInput, setPlaygroundInput] = useState(
    '{"source_os":"android","app":"Google Wallet","title":"Eurospin","notification":"Paid €24.50 with Mastercard"}',
  );
  const [testingPlayground, setTestingPlayground] = useState(false);
  const [playgroundResult, setPlaygroundResult] = useState<PlaygroundResult | null>(null);

  const builtInKeyActive = hasBuiltInAiToken();

  const fetchAvailableModels = async () => {
    const token = getEffectiveAiToken(form.aiToken);
    if (!token) {
      toast.error('Enter a Google AI Studio API Key first.');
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

  const runLivePlayground = async () => {
    const input = playgroundInput.trim();
    if (!input) {
      toast.error('Enter a merchant name or sample notification first.');
      return;
    }
    setTestingPlayground(true);
    try {
      const categoryNames = categories.map((c) => c.name);
      setKeywordMap(keywordMap);

      let parsed = parseTaskPayload(input, { defaultCurrency: baseCurrency, accounts });
      if (!parsed && (input.includes('{') || /\d/.test(input))) {
        parsed = await parseTaskWithAIFallback(input, {
          defaultCurrency: baseCurrency,
          accounts,
          aiToken: form.aiToken,
          aiModel: form.aiModel,
        });
      }

      const descriptionForCat = parsed ? parsed.description : input;
      const catResult = await categorizeTransactionDetailed(
        descriptionForCat,
        form.aiToken,
        form.aiModel,
        categoryNames,
      );

      setPlaygroundResult({
        parsed,
        category: catResult.category,
        source: catResult.source,
        matchedKeyword: catResult.matchedKeyword,
        modelUsed: catResult.modelUsed,
        error: catResult.error,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTestingPlayground(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Optional Google AI Studio Key */}
      <section className="rounded-2xl bg-violet-500/[0.08] dark:bg-violet-400/[0.09] p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[17px] font-semibold text-foreground flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Google AI Studio (Optional)
            </h3>
            <span className="text-xs font-medium text-violet-700 dark:text-violet-300">
              {form.aiToken.trim()
                ? 'Your key active'
                : builtInKeyActive
                  ? 'Built-in beta key active'
                  : '100% local mode'}
            </span>
          </div>
          <p className="text-[15px] leading-relaxed text-foreground/75">
            Local keywords and offline OCR always run first. Add your own free Google AI Studio key only for messy receipts or unknown merchants—stored strictly in this browser.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="settings-ai-token" className="text-sm font-medium">
              API Key
            </Label>
            <Input
              id="settings-ai-token"
              type="password"
              value={form.aiToken}
              onChange={(e) => onUpdateField('aiToken', e.target.value)}
              placeholder={builtInKeyActive ? 'Using built-in key (optional override)' : 'Paste your free Google AI Studio key'}
              className="h-10 bg-background"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="settings-ai-model" className="text-sm font-medium">
              Model
            </Label>
            <div className="flex gap-2">
              {availableModels.length > 0 ? (
                <Select
                  value={form.aiModel}
                  onValueChange={(v) => onUpdateField('aiModel', v)}
                >
                  <SelectTrigger id="settings-ai-model" className="flex-1 h-10 bg-background">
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
                  className="flex-1 h-10 bg-background font-mono text-sm"
                />
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => void fetchAvailableModels()}
                disabled={loadingModels}
                className="h-10 gap-1.5 shrink-0"
              >
                <RefreshCw className={cn('h-4 w-4', loadingModels && 'animate-spin')} />
                {loadingModels ? 'Loading…' : 'Load Models'}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Live Notification & Category Tester */}
      <section className="space-y-4 pt-2">
        <div className="space-y-1">
          <h3 className="text-[17px] font-semibold text-foreground">Live Notification &amp; Category Tester</h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Paste any shop name or bank notification to preview the detected amount, account, and category.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <Input
            id="settings-playground-input"
            value={playgroundInput}
            onChange={(e) => setPlaygroundInput(e.target.value)}
            placeholder='e.g. "eurospin" or {"source_os":"android","app":"Revolut","title":"Paid €14.50 at Lidl"}'
            className="h-10 font-mono text-sm flex-1"
            onKeyDown={(e) => e.key === 'Enter' && void runLivePlayground()}
          />
          <Button
            type="button"
            onClick={() => void runLivePlayground()}
            disabled={testingPlayground}
            className="h-10 shrink-0"
          >
            {testingPlayground ? 'Testing…' : 'Test Live'}
          </Button>
        </div>

        {playgroundResult && (
          <div className="rounded-2xl bg-muted/50 p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 text-white px-3.5 py-1 text-sm font-semibold">
                {playgroundResult.category}
              </span>
              <span className="rounded-full bg-background px-3 py-1 text-sm font-medium text-foreground/80">
                {playgroundResult.source === 'keyword'
                  ? `Matched keyword "${playgroundResult.matchedKeyword}"`
                  : playgroundResult.source === 'ai'
                    ? `AI (${playgroundResult.modelUsed})`
                    : 'Fallback (Other)'}
              </span>
            </div>

            {playgroundResult.parsed ? (
              <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-[14.5px] text-muted-foreground">
                <span>
                  <strong className="font-medium text-foreground">Amount:</strong>{' '}
                  <span className="tabular-nums">
                    {formatCurrency(playgroundResult.parsed.amount, playgroundResult.parsed.currency)}
                  </span>
                </span>
                <span>
                  <strong className="font-medium text-foreground">Merchant:</strong>{' '}
                  {playgroundResult.parsed.description}
                </span>
                <span>
                  <strong className="font-medium text-foreground">Account:</strong>{' '}
                  {playgroundResult.parsed.matchedAccount?.name || 'None matched'}
                </span>
                <span>
                  <strong className="font-medium text-foreground">Type:</strong>{' '}
                  {playgroundResult.parsed.type}
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Tested as plain merchant text.</p>
            )}

            {playgroundResult.error && (
              <p className="text-sm text-destructive">AI note: {playgroundResult.error}</p>
            )}
          </div>
        )}
      </section>

      {/* 3. Match & Merge Simulator (quiet power-user strip) */}
      <section className="pt-6 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-lg">
          <p className="text-[16px] font-semibold text-foreground flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Match &amp; Merge Simulator
          </p>
          <p className="text-[14.5px] leading-relaxed text-muted-foreground">
            Run safe sandbox tests for unpaid, recurring, and project matching—or inspect your real data read-only.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={onOpenMatchSimulator}
          className="gap-2 shrink-0"
        >
          <FlaskConical className="h-4 w-4" />
          Launch Simulator
        </Button>
      </section>
    </div>
  );
}
