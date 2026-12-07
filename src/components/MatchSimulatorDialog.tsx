import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  Mail,
  Smartphone,
  RotateCcw,
  ShieldCheck,
  Repeat,
  Eye,
  EyeOff,
  Sparkles,
  Check,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import {
  SUPPORTED_CURRENCIES,
  type Currency,
  type TransactionType,
} from '@/lib/types';
import { parseEmailReceipt, parseTaskPayload } from '@/lib/notificationParser';
import {
  buildSandboxDataset,
  evaluateMatchPipeline,
  formatOutcomeLabel,
  simulateMergeWithUnpaidTx,
  type MatchPipelineWorld,
  type SimulatedIncomingTx,
} from '@/lib/match-simulator';
import {
  FutureMatchBanner,
  RecurringMatchBanner,
} from '@/components/transactions/FutureMatchBanner';
import { ProjectItemMatchBanner } from '@/components/transactions/ProjectItemMatchBanner';
import { ProjectSuggestionBanner } from '@/components/transactions/ProjectSuggestionBanner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface MatchSimulatorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ResolvedAction {
  kind: 'merged' | 'linked' | 'assigned' | 'confirmed' | 'dismissed';
  summary: string;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function MatchSimulatorDialog({ open, onOpenChange }: MatchSimulatorDialogProps) {
  if (!open) return null;
  return <MatchSimulatorDialogInner open={open} onOpenChange={onOpenChange} />;
}

function MatchSimulatorDialogInner({ open, onOpenChange }: MatchSimulatorDialogProps) {
  const {
    baseCurrency,
    accounts,
    transactions,
    recurringTransactions,
    projects,
    projectItems,
    projectCategoriesEnabled,
  } = useData();

  const [modeTab, setModeTab] = useState<'sandbox' | 'real'>('sandbox');

  // ── SANDBOX STATE (100% in-memory) ────────────────────────────────────
  const [sandboxSeed, setSandboxSeed] = useState(0);
  const initialDataset = useMemo(
    () => buildSandboxDataset(baseCurrency),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseCurrency, sandboxSeed],
  );
  const [sandboxWorld, setSandboxWorld] = useState<MatchPipelineWorld>(() => initialDataset.world);
  const [resolvedByScenario, setResolvedByScenario] = useState<Record<string, ResolvedAction>>({});
  const [showWorldInspector, setShowWorldInspector] = useState(false);

  // Baseline diagnostics against the fresh initial world (checks whether the engine passes all sub-cases)
  const baselineResults = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateMatchPipeline>>();
    for (const sc of initialDataset.scenarios) {
      map.set(sc.id, evaluateMatchPipeline(sc.incoming, initialDataset.world));
    }
    return map;
  }, [initialDataset]);

  // Live results against the mutable in-memory sandbox world (updates as user clicks Merge/Link/Assign)
  const liveResults = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateMatchPipeline>>();
    for (const sc of initialDataset.scenarios) {
      map.set(sc.id, evaluateMatchPipeline(sc.incoming, sandboxWorld));
    }
    return map;
  }, [initialDataset.scenarios, sandboxWorld]);

  const passedCount = useMemo(() => {
    let count = 0;
    for (const sc of initialDataset.scenarios) {
      if (baselineResults.get(sc.id)?.outcome === sc.expectedOutcome) count++;
    }
    return count;
  }, [initialDataset.scenarios, baselineResults]);

  const resetSandbox = () => {
    const fresh = buildSandboxDataset(baseCurrency);
    setSandboxSeed(s => s + 1);
    setSandboxWorld(fresh.world);
    setResolvedByScenario({});
    toast.success('Sandbox reset to initial state');
  };

  const undoScenario = (scenarioId: string) => {
    // Re-sync world cleanly from initial dataset minus any OTHER resolved scenarios is complex,
    // so simply reset this scenario's resolved badge and restore initial world if no other mutations exist.
    setResolvedByScenario(prev => {
      const next = { ...prev };
      delete next[scenarioId];
      if (Object.keys(next).length === 0) {
        setSandboxWorld(initialDataset.world);
      }
      return next;
    });
  };

  // ── REAL DATA READ-ONLY TESTER STATE ──────────────────────────────────
  const [rawInput, setRawInput] = useState('');
  const [realSource, setRealSource] = useState<'todoist' | 'email'>('todoist');
  const [realDesc, setRealDesc] = useState('Sample Coffee Shop');
  const [realAmount, setRealAmount] = useState('15.50');
  const [realCurrency, setRealCurrency] = useState<Currency>(baseCurrency);
  const [realType, setRealType] = useState<TransactionType>('expense');
  const [realDate, setRealDate] = useState<string>(() => getTodayIso());
  const [realCategory, setRealCategory] = useState('');

  const realWorld: MatchPipelineWorld = useMemo(
    () => ({
      transactions,
      recurringTransactions,
      projects,
      projectItems,
      useProjectCategories: projectCategoriesEnabled,
    }),
    [transactions, recurringTransactions, projects, projectItems, projectCategoriesEnabled],
  );

  const realIncoming: SimulatedIncomingTx = useMemo(() => {
    const parsedAmt = parseFloat(realAmount);
    return {
      id: 'sim-real-probe',
      source: realSource,
      rawPreview: rawInput.trim() || `${realSource} · ${realDesc}`,
      description: realDesc.trim() || 'Test Expense',
      amount: Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0,
      currency: realCurrency,
      type: realType,
      date: realDate || getTodayIso(),
      category: realCategory.trim() || undefined,
    };
  }, [realSource, rawInput, realDesc, realAmount, realCurrency, realType, realDate, realCategory]);

  const realResult = useMemo(() => {
    if (realIncoming.amount <= 0) return null;
    return evaluateMatchPipeline(realIncoming, realWorld);
  }, [realIncoming, realWorld]);

  // Quick-fill presets derived from the user's real DB (read-only)
  const realPresets = useMemo(() => {
    const presets: Array<{
      id: string;
      label: string;
      tag: string;
      apply: () => void;
    }> = [];

    const unpaidTx = transactions.find(t => !t.paid && !t.ignored);
    if (unpaidTx) {
      presets.push({
        id: `unpaid-${unpaidTx.id}`,
        label: unpaidTx.description,
        tag: 'Unpaid Tx',
        apply: () => {
          setRealSource('todoist');
          setRealDesc(`POS ${unpaidTx.description}`);
          setRealAmount(String(unpaidTx.amount));
          setRealCurrency(unpaidTx.currency);
          setRealType(unpaidTx.type);
          setRealDate(unpaidTx.date);
          setRealCategory(unpaidTx.category ?? '');
        },
      });
    }

    const paidTx = transactions.find(t => t.paid && !t.ignored);
    if (paidTx) {
      presets.push({
        id: `paid-${paidTx.id}`,
        label: paidTx.description,
        tag: 'Paid Guardrail',
        apply: () => {
          setRealSource('todoist');
          setRealDesc(paidTx.description);
          setRealAmount(String(paidTx.amount));
          setRealCurrency(paidTx.currency);
          setRealType(paidTx.type);
          setRealDate(paidTx.date);
          setRealCategory(paidTx.category ?? '');
        },
      });
    }

    const activeRule = recurringTransactions.find(rt => !rt.ignored);
    if (activeRule) {
      presets.push({
        id: `rt-${activeRule.id}`,
        label: activeRule.description,
        tag: 'Recurring',
        apply: () => {
          setRealSource('email');
          setRealDesc(activeRule.matchAliases?.[0] || `Merchant ${activeRule.description}`);
          setRealAmount(String(activeRule.amount));
          setRealCurrency(activeRule.currency);
          setRealType(activeRule.type);
          setRealDate(getTodayIso());
          setRealCategory(activeRule.category ?? '');
        },
      });
    }

    const activeProj = projects.find(p => !p.archived && !p.ignored);
    if (activeProj) {
      const unpaidItem = projectItems.find(
        i => i.projectId === activeProj.id && !i.paid && !i.ignored && !i.isEstimate,
      );
      presets.push({
        id: `proj-${activeProj.id}`,
        label: unpaidItem ? `${activeProj.name} › ${unpaidItem.description}` : activeProj.name,
        tag: unpaidItem ? 'Project Item' : 'Project',
        apply: () => {
          setRealSource('email');
          setRealDesc(unpaidItem ? unpaidItem.description : `Expense during ${activeProj.name}`);
          setRealAmount(String(unpaidItem ? unpaidItem.amount : 45));
          setRealCurrency(unpaidItem ? unpaidItem.currency : baseCurrency);
          setRealType(unpaidItem ? unpaidItem.type : 'expense');
          setRealDate(activeProj.startDate || getTodayIso());
          setRealCategory(unpaidItem?.category ?? 'Dining');
        },
      });
    }

    return presets;
  }, [transactions, recurringTransactions, projects, projectItems, baseCurrency]);

  const handleParseRawIntoRealForm = () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      toast.error('Paste a Todoist payload or email receipt first.');
      return;
    }
    const parsed =
      parseTaskPayload(trimmed, { defaultCurrency: baseCurrency, accounts }) ??
      parseEmailReceipt(
        { body: trimmed, requireReceiptKeyword: false },
        { defaultCurrency: baseCurrency, accounts },
      );

    if (!parsed || parsed.amount <= 0) {
      toast.error('Could not parse an amount from that text.');
      return;
    }
    setRealSource(parsed.format === 'email_json' || parsed.format === 'email_text' ? 'email' : 'todoist');
    setRealDesc(parsed.description);
    setRealAmount(String(parsed.amount));
    setRealCurrency(parsed.currency);
    setRealType(parsed.type);
    if (parsed.date) setRealDate(parsed.date);
    toast.success(`Parsed "${parsed.description}" (${formatCurrency(parsed.amount, parsed.currency)})`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-primary" />
            Match &amp; Merge Training Simulator
          </DialogTitle>
          <DialogDescription>
            Simulate incoming Todoist &amp; email scrapes across every matching scenario — practice banners and verify guardrails without touching your database.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            <strong>Read-only sandbox:</strong> All merges, links, and assignments here run strictly in memory and never modify your real transactions, recurring rules, or projects.
          </span>
        </div>

        <Tabs
          value={modeTab}
          onValueChange={(v) => setModeTab(v as 'sandbox' | 'real')}
          className="flex-1 overflow-hidden flex flex-col pt-1"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="sandbox">Training Scenarios (Fake Data)</TabsTrigger>
            <TabsTrigger value="real">Test Against My Real Data (Read-Only)</TabsTrigger>
          </TabsList>

          {/* ── TAB 1: TRAINING SANDBOX ──────────────────────────────── */}
          <TabsContent value="sandbox" className="flex-1 overflow-y-auto mt-3 pr-1 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                {passedCount === initialDataset.scenarios.length ? (
                  <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    {passedCount}/{initialDataset.scenarios.length} checks passed
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    {passedCount}/{initialDataset.scenarios.length} checks passed
                  </Badge>
                )}
                <span className="text-muted-foreground hidden sm:inline">
                  Click any banner action below to practice resolving incoming scrapes.
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => setShowWorldInspector(v => !v)}
                >
                  {showWorldInspector ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showWorldInspector ? 'Hide Fake World' : 'Inspect Fake World'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={resetSandbox}
                >
                  <RotateCcw className="h-3 w-3" /> Reset Sandbox
                </Button>
              </div>
            </div>

            {showWorldInspector && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 rounded-lg border bg-muted/20 p-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-foreground">Fake Transactions ({sandboxWorld.transactions.length})</div>
                  {sandboxWorld.transactions.map(tx => (
                    <div key={tx.id} className="rounded border bg-background px-2 py-1 flex items-center justify-between gap-1">
                      <div className="truncate">
                        <span className="font-medium">{tx.description}</span>
                        <span className="text-[10px] text-muted-foreground block">
                          {formatDisplayDate(tx.date)} · {tx.paid ? 'Paid' : 'Unpaid'}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] shrink-0">
                        {formatCurrency(tx.amount, tx.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-foreground">Fake Recurring Rules ({sandboxWorld.recurringTransactions.length})</div>
                  {sandboxWorld.recurringTransactions.map(rt => (
                    <div key={rt.id} className="rounded border bg-background px-2 py-1 flex items-center justify-between gap-1">
                      <div className="truncate">
                        <span className="font-medium">{rt.description}</span>
                        <span className="text-[10px] text-muted-foreground block">
                          {rt.frequency} · {rt.matchAliases?.length ? `aliases: ${rt.matchAliases.join(', ')}` : 'no aliases'}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] shrink-0">
                        {formatCurrency(rt.amount, rt.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-foreground">Fake Projects ({sandboxWorld.projects.length})</div>
                  {sandboxWorld.projects.map(p => {
                    const items = sandboxWorld.projectItems.filter(i => i.projectId === p.id);
                    return (
                      <div key={p.id} className="rounded border bg-background px-2 py-1 space-y-0.5">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {p.startDate ? formatDisplayDate(p.startDate) : ''} – {p.endDate ? formatDisplayDate(p.endDate) : ''}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {items.map(i => `${i.description}${i.paid ? ' (paid)' : ''}`).join(', ')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5 pb-2">
              {initialDataset.scenarios.map(sc => {
                const baseline = baselineResults.get(sc.id)!;
                const live = liveResults.get(sc.id)!;
                const passed = baseline.outcome === sc.expectedOutcome;
                const resolved = resolvedByScenario[sc.id];

                return (
                  <div
                    key={sc.id}
                    className={cn(
                      'rounded-lg border p-3 space-y-2 transition-colors',
                      resolved
                        ? 'bg-muted/20 border-border/70'
                        : 'bg-background',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-sm">{sc.title}</span>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1">
                            {sc.incoming.source === 'email' ? (
                              <Mail className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <Smartphone className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                            )}
                            {sc.incoming.source === 'email' ? 'Email' : 'Todoist'}
                          </Badge>
                          <Badge
                            variant={passed ? 'secondary' : 'destructive'}
                            className={cn(
                              'text-[10px] px-1.5 py-0 gap-0.5',
                              passed && 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                            )}
                          >
                            {passed ? <CheckCircle2 className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
                            {passed ? 'PASS' : `FAIL (got ${formatOutcomeLabel(baseline.outcome)})`}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{sc.subtitle}</p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">
                        -{formatCurrency(sc.incoming.amount, sc.incoming.currency)}
                      </span>
                    </div>

                    <div className="rounded bg-muted/40 px-2.5 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-[11px] text-foreground/90 truncate">
                        {sc.incoming.rawPreview}
                      </div>
                      <div className="text-[11px] text-muted-foreground shrink-0">
                        {formatDisplayDate(sc.incoming.date)}
                        {sc.incoming.category ? ` · ${sc.incoming.category}` : ''}
                      </div>
                    </div>

                    {/* Interactive banner / resolution state */}
                    {resolved ? (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30 px-2.5 py-1.5 text-xs">
                        <span className="text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          {resolved.summary}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] gap-1 px-2"
                          onClick={() => undoScenario(sc.id)}
                        >
                          <Undo2 className="h-3 w-3" /> Undo
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {live.matchedRecurringRule && (
                          <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2 py-0.5 text-[11px]">
                            <Repeat className="h-3 w-3 text-primary shrink-0" />
                            <span>
                              Auto-linked to <strong className="font-semibold">{live.matchedRecurringRule.description}</strong>
                              {live.importedTx.originalDescription && (
                                <span className="text-muted-foreground"> (from &ldquo;{live.importedTx.originalDescription}&rdquo;)</span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setResolvedByScenario(prev => ({
                                  ...prev,
                                  [sc.id]: {
                                    kind: 'confirmed',
                                    summary: `Confirmed auto-linked recurring "${live.matchedRecurringRule!.description}" in sandbox`,
                                  },
                                }))
                              }
                              className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                            >
                              Confirm
                            </button>
                          </div>
                        )}

                        {live.futureMatch && (
                          <FutureMatchBanner
                            match={live.futureMatch}
                            onMerge={() => {
                              const target = live.futureMatch!.transaction;
                              const merged = simulateMergeWithUnpaidTx(live.importedTx, target, true);
                              setSandboxWorld(prev => ({
                                ...prev,
                                transactions: [
                                  ...prev.transactions.filter(t => t.id !== target.id),
                                  merged,
                                ],
                              }));
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: {
                                  kind: 'merged',
                                  summary: `Merged with unpaid "${target.description}" → paid "${merged.description}" (${formatCurrency(merged.amount, merged.currency)}) in sandbox`,
                                },
                              }));
                            }}
                            onDismiss={() =>
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: { kind: 'dismissed', summary: 'Dismissed unpaid match suggestion in sandbox' },
                              }))
                            }
                          />
                        )}

                        {live.recurringOccurrenceMatch && (
                          <RecurringMatchBanner
                            match={live.recurringOccurrenceMatch}
                            onLink={() => {
                              const rule = live.recurringOccurrenceMatch!.recurring;
                              setSandboxWorld(prev => ({
                                ...prev,
                                recurringTransactions: prev.recurringTransactions.map(rt =>
                                  rt.id === rule.id
                                    ? {
                                        ...rt,
                                        matchAliases: Array.from(
                                          new Set([...(rt.matchAliases ?? []), sc.incoming.description]),
                                        ),
                                      }
                                    : rt,
                                ),
                                transactions: [
                                  ...prev.transactions,
                                  {
                                    ...live.importedTx,
                                    description: rule.description,
                                    originalDescription: sc.incoming.description,
                                    recurringId: rule.id,
                                    needsReview: false,
                                  },
                                ],
                              }));
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: {
                                  kind: 'linked',
                                  summary: `Linked to recurring "${rule.description}" & saved alias "${sc.incoming.description}" in sandbox`,
                                },
                              }));
                            }}
                            onDismiss={() =>
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: { kind: 'dismissed', summary: 'Dismissed recurring occurrence suggestion in sandbox' },
                              }))
                            }
                          />
                        )}

                        {live.projectItemMatch && (
                          <ProjectItemMatchBanner
                            match={live.projectItemMatch}
                            onMerge={() => {
                              const { project, item, parentEstimate } = live.projectItemMatch!;
                              setSandboxWorld(prev => ({
                                ...prev,
                                projectItems: prev.projectItems.map(i =>
                                  i.id === item.id ? { ...i, paid: true, amount: sc.incoming.amount } : i,
                                ),
                              }));
                              const path = parentEstimate
                                ? `${project.name} › ${parentEstimate.description} › ${item.description}`
                                : `${project.name} › ${item.description}`;
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: {
                                  kind: 'merged',
                                  summary: `Merged with planned project item "${path}" in sandbox`,
                                },
                              }));
                            }}
                            onDismiss={() =>
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: { kind: 'dismissed', summary: 'Dismissed project item match in sandbox' },
                              }))
                            }
                          />
                        )}

                        {live.projectSuggestion && (
                          <ProjectSuggestionBanner
                            suggestion={live.projectSuggestion}
                            onApply={(projectId, estimateBudgetId) => {
                              const proj = sandboxWorld.projects.find(p => p.id === projectId);
                              const est = estimateBudgetId
                                ? sandboxWorld.projectItems.find(i => i.id === estimateBudgetId)
                                : undefined;
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: {
                                  kind: 'assigned',
                                  summary: est
                                    ? `Assigned to "${proj?.name} › ${est.description}" in sandbox`
                                    : `Assigned to project "${proj?.name}" in sandbox`,
                                },
                              }));
                            }}
                            onDismiss={() =>
                              setResolvedByScenario(prev => ({
                                ...prev,
                                [sc.id]: { kind: 'dismissed', summary: 'Dismissed project suggestion in sandbox' },
                              }))
                            }
                          />
                        )}

                        {live.outcome === 'none' && (
                          <div className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                            <ShieldCheck className="h-3 w-3 text-emerald-600" />
                            <span>No match suggested — treated as standalone paid expense</span>
                            <button
                              type="button"
                              onClick={() =>
                                setResolvedByScenario(prev => ({
                                  ...prev,
                                  [sc.id]: { kind: 'confirmed', summary: 'Confirmed as standalone expense in sandbox' },
                                }))
                              }
                              className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground hover:opacity-90 cursor-pointer"
                            >
                              Confirm
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      <strong className="text-foreground/80">Why:</strong> {sc.explanation}
                    </p>
                  </div>
                );
              })}
            </div>
          </TabsContent>

          {/* ── TAB 2: TEST AGAINST REAL DATA (READ-ONLY) ────────────── */}
          <TabsContent value="real" className="flex-1 overflow-y-auto mt-3 pr-1 space-y-4">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Optional: Parse Raw Todoist JSON or Email Receipt Text
              </Label>
              <div className="flex gap-2">
                <Input
                  value={rawInput}
                  onChange={e => setRawInput(e.target.value)}
                  placeholder='Paste e.g. {"source_os":"android","title":"Coop","notification":"Paid CHF 31.00"} or email text'
                  className="text-xs font-mono h-8"
                  onKeyDown={e => e.key === 'Enter' && handleParseRawIntoRealForm()}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 text-xs shrink-0"
                  onClick={handleParseRawIntoRealForm}
                >
                  Parse &amp; Fill
                </Button>
              </div>
            </div>

            {realPresets.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Quick-fill from your real data:</Label>
                <div className="flex flex-wrap gap-1.5">
                  {realPresets.map(p => (
                    <Button
                      key={p.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1.5"
                      onClick={p.apply}
                    >
                      <Badge variant="secondary" className="text-[10px] px-1 py-0">{p.tag}</Badge>
                      <span className="truncate max-w-[160px]">{p.label}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border p-3">
              <div className="space-y-1">
                <Label className="text-xs">Source</Label>
                <Select value={realSource} onValueChange={v => setRealSource(v as 'todoist' | 'email')}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todoist">Todoist / Mobile</SelectItem>
                    <SelectItem value="email">Email Receipt</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Merchant / Description</Label>
                <Input
                  value={realDesc}
                  onChange={e => setRealDesc(e.target.value)}
                  className="h-8 text-xs"
                  placeholder="e.g. Trattoria Da Mario"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Amount</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realAmount}
                  onChange={e => setRealAmount(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Currency</Label>
                <Select value={realCurrency} onValueChange={v => setRealCurrency(v as Currency)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Type</Label>
                <Select value={realType} onValueChange={v => setRealType(v as TransactionType)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="revenue">Revenue</SelectItem>
                    <SelectItem value="investment">Investment</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={realDate}
                  onChange={e => setRealDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Category (optional)</Label>
                <Input
                  value={realCategory}
                  onChange={e => setRealCategory(e.target.value)}
                  className="h-8 text-xs"
                  placeholder="e.g. Dining, Transport, Health"
                />
              </div>
            </div>

            {realResult ? (
              <div className="rounded-lg border p-3.5 space-y-2.5 bg-muted/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">Live Pipeline Result:</span>
                    <Badge variant={realResult.outcome === 'none' ? 'secondary' : 'default'}>
                      {formatOutcomeLabel(realResult.outcome)}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {realResult.importedTx.needsReview ? 'Flagged needsReview' : 'Auto-confirmed'}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Scanned {transactions.filter(t => !t.paid && !t.ignored).length} unpaid tx · {recurringTransactions.filter(r => !r.ignored).length} recurring · {projects.filter(p => !p.archived && !p.ignored).length} projects
                  </span>
                </div>

                {realResult.matchedRecurringRule && (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs">
                    <Repeat className="h-3.5 w-3.5 text-primary" />
                    <span>
                      Auto-linked to <strong>{realResult.matchedRecurringRule.description}</strong>
                      {realResult.importedTx.originalDescription
                        ? ` (original: "${realResult.importedTx.originalDescription}")`
                        : ''}
                    </span>
                  </div>
                )}

                {realResult.futureMatch && (
                  <FutureMatchBanner
                    match={realResult.futureMatch}
                    onMerge={() =>
                      toast.info(`Read-only preview: would merge with "${realResult.futureMatch!.transaction.description}"`)
                    }
                    onDismiss={() => toast.info('Read-only preview: dismissed')}
                  />
                )}

                {realResult.recurringOccurrenceMatch && (
                  <RecurringMatchBanner
                    match={realResult.recurringOccurrenceMatch}
                    onLink={() =>
                      toast.info(`Read-only preview: would link to "${realResult.recurringOccurrenceMatch!.recurring.description}"`)
                    }
                    onDismiss={() => toast.info('Read-only preview: dismissed')}
                  />
                )}

                {realResult.projectItemMatch && (
                  <ProjectItemMatchBanner
                    match={realResult.projectItemMatch}
                    onMerge={() =>
                      toast.info(`Read-only preview: would merge with "${realResult.projectItemMatch!.item.description}"`)
                    }
                    onDismiss={() => toast.info('Read-only preview: dismissed')}
                  />
                )}

                {realResult.projectSuggestion && (
                  <ProjectSuggestionBanner
                    suggestion={realResult.projectSuggestion}
                    onApply={(projId, estId) => {
                      const proj = projects.find(p => p.id === projId);
                      const est = estId ? projectItems.find(i => i.id === estId) : undefined;
                      toast.info(
                        est
                          ? `Read-only preview: would assign to "${proj?.name} › ${est.description}"`
                          : `Read-only preview: would assign to "${proj?.name}"`,
                      );
                    }}
                    onDismiss={() => toast.info('Read-only preview: dismissed')}
                  />
                )}

                {realResult.outcome === 'none' && (
                  <p className="text-xs text-muted-foreground">
                    No unpaid transaction, recurring rule, or active project matched this simulated scrape. Already-paid transactions are intentionally excluded.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-4">
                Enter an amount greater than 0 to run the read-only matching pipeline.
              </p>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="mt-3 border-t pt-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
