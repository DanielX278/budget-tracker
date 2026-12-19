import { useState, useMemo } from 'react';
import { Repeat, Link2, Plus, Unlink, X, Info } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/lib/currency-service';
import { evaluateMathExpression, formatDisplayDate, cn } from '@/lib/utils';
import {
  findMatchingRecurringRule,
  findRetroactiveMatches,
  getRulePatterns,
  normalizeDescription,
} from '@/lib/recurring-matcher';
import {
  SUPPORTED_CURRENCIES,
  CURRENCY_NAMES,
  type Currency,
  type RecurrenceFrequency,
  type RecurringTransaction,
  type Transaction,
  type TransactionType,
} from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import { toast } from 'sonner';

interface LinkRecurringDialogProps {
  transaction: Transaction | null;
  initialRuleId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LinkRecurringDialog({ transaction, initialRuleId, open, onOpenChange }: LinkRecurringDialogProps) {
  if (!open || !transaction) return null;
  return (
    <LinkRecurringDialogInner
      key={`${transaction.id}-${initialRuleId ?? ''}`}
      transaction={transaction}
      initialRuleId={initialRuleId}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

function LinkRecurringDialogInner({
  transaction,
  initialRuleId,
  open,
  onOpenChange,
}: {
  transaction: Transaction;
  initialRuleId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    recurringTransactions: allRecurringTransactions,
    transactions,
    addRecurringTransaction,
    updateRecurringTransaction,
    updateTransaction,
  } = useData();

  const recurringTransactions = useMemo(
    () => allRecurringTransactions.filter(rt => !rt.isEstimate),
    [allRecurringTransactions],
  );

  const rawTxName = (transaction.originalDescription || transaction.description).trim();

  const initialMatch = useMemo(() => {
    if (transaction.recurringId) {
      return { mode: 'existing' as const, ruleId: transaction.recurringId };
    }
    if (initialRuleId && recurringTransactions.some(rt => rt.id === initialRuleId)) {
      return { mode: 'existing' as const, ruleId: initialRuleId };
    }
    const suggested = findMatchingRecurringRule(transaction, recurringTransactions);
    if (suggested) {
      return { mode: 'existing' as const, ruleId: suggested.id };
    }
    const sameTypeFirst = recurringTransactions.find(rt => !rt.ignored && rt.type === transaction.type);
    return {
      mode: 'create' as const,
      ruleId: sameTypeFirst?.id ?? recurringTransactions[0]?.id ?? '',
    };
  }, [transaction, initialRuleId, recurringTransactions]);

  const [mode, setMode] = useState<'create' | 'existing'>(() => initialMatch.mode);

  // --- Create new recurring state ---
  const [newDesc, setNewDesc] = useState(() => transaction.description);
  const [newAmount, setNewAmount] = useState(() => transaction.amount.toString());
  const [newCurrency, setNewCurrency] = useState<Currency>(() => transaction.currency);
  const [newType, setNewType] = useState<TransactionType>(() => transaction.type);
  const [newFrequency, setNewFrequency] = useState<RecurrenceFrequency>('monthly');
  const [newStartDate, setNewStartDate] = useState(() => transaction.date);
  const [newEndDate, setNewEndDate] = useState('');
  const [newVariableAmount, setNewVariableAmount] = useState(false);
  const [newAliases, setNewAliases] = useState<string[]>(() => (rawTxName ? [rawTxName] : []));
  const [aliasInput, setAliasInput] = useState('');
  const [applyRetroCreate, setApplyRetroCreate] = useState(true);

  // --- Link to existing state ---
  const [selectedRuleId, setSelectedRuleId] = useState<string>(() => initialMatch.ruleId);
  const [ruleSearch, setRuleSearch] = useState('');
  const [renameToRule, setRenameToRule] = useState(true);
  const [saveAliasOnRule, setSaveAliasOnRule] = useState(true);
  const [applyRetroExisting, setApplyRetroExisting] = useState(true);

  // --- Unlink state ---
  const [restoreOriginalOnUnlink, setRestoreOriginalOnUnlink] = useState(() => Boolean(transaction.originalDescription));

  const currentlyLinkedRule = useMemo(() => {
    if (!transaction.recurringId) return null;
    return recurringTransactions.find(rt => rt.id === transaction.recurringId) ?? null;
  }, [transaction.recurringId, recurringTransactions]);

  const sortedRules = useMemo(() => {
    if (!transaction) return recurringTransactions;
    const q = ruleSearch.trim().toLowerCase();
    return [...recurringTransactions]
      .filter(rt => {
        if (!q) return true;
        const patterns = getRulePatterns(rt).join(' ').toLowerCase();
        return patterns.includes(q) || (rt.category?.toLowerCase().includes(q) ?? false);
      })
      .sort((a, b) => {
        // Currently linked first, then matching type, then alphabetical
        if (a.id === transaction.recurringId) return -1;
        if (b.id === transaction.recurringId) return 1;
        const aSame = a.type === transaction.type ? 0 : 1;
        const bSame = b.type === transaction.type ? 0 : 1;
        if (aSame !== bSame) return aSame - bSame;
        return a.description.localeCompare(b.description);
      });
  }, [recurringTransactions, transaction, ruleSearch]);

  const selectedRule: RecurringTransaction | null = useMemo(
    () => recurringTransactions.find(rt => rt.id === selectedRuleId) ?? null,
    [recurringTransactions, selectedRuleId],
  );

  // Retroactive matches for Create mode
  const retroMatchesCreate = useMemo(() => {
    if (!transaction) return [];
    const parsedAmt = evaluateMathExpression(newAmount);
    const amountVal = !isNaN(parsedAmt) && parsedAmt > 0 ? parsedAmt : transaction.amount;
    const patterns = Array.from(
      new Set([newDesc.trim(), rawTxName, ...newAliases].filter(Boolean)),
    );
    return findRetroactiveMatches(
      {
        type: newType,
        amount: amountVal,
        currency: newCurrency,
        patterns,
        variableAmount: newVariableAmount,
      },
      transactions,
      { excludeTxId: transaction.id, onlyPaid: true },
    );
  }, [transaction, newDesc, rawTxName, newAliases, newType, newAmount, newCurrency, newVariableAmount, transactions]);

  // Retroactive matches for Existing mode
  const retroMatchesExisting = useMemo(() => {
    if (!transaction || !selectedRule) return [];
    const existingPatterns = getRulePatterns(selectedRule);
    const patterns = saveAliasOnRule && rawTxName
      ? Array.from(new Set([...existingPatterns, rawTxName]))
      : existingPatterns;
    return findRetroactiveMatches(
      {
        type: selectedRule.type,
        amount: selectedRule.amount,
        currency: selectedRule.currency,
        patterns,
        variableAmount: selectedRule.variableAmount,
      },
      transactions,
      { excludeTxId: transaction.id, onlyPaid: true },
    );
  }, [transaction, selectedRule, saveAliasOnRule, rawTxName, transactions]);

  const rawAliasAlreadyOnSelectedRule = useMemo(() => {
    if (!selectedRule || !rawTxName) return true;
    const norm = normalizeDescription(rawTxName);
    return getRulePatterns(selectedRule).some(p => normalizeDescription(p) === norm);
  }, [selectedRule, rawTxName]);

  const addAliasChip = () => {
    const clean = aliasInput.trim();
    if (!clean) return;
    if (!newAliases.some(a => normalizeDescription(a) === normalizeDescription(clean))) {
      setNewAliases(prev => [...prev, clean]);
    }
    setAliasInput('');
  };

  const removeAliasChip = (alias: string) => {
    setNewAliases(prev => prev.filter(a => a !== alias));
  };

  const handleCreateAndLink = () => {
    if (!transaction) return;
    const amount = evaluateMathExpression(newAmount);
    const displayName = newDesc.trim();
    if (!displayName || isNaN(amount) || amount <= 0) {
      toast.error('Please enter a valid name and amount.');
      return;
    }

    // Ensure the raw scraped name is kept as an alias whenever renamed (or if explicitly listed)
    const aliases = new Set<string>(newAliases.map(a => a.trim()).filter(Boolean));
    if (rawTxName && normalizeDescription(rawTxName) !== normalizeDescription(displayName)) {
      aliases.add(rawTxName);
    }
    // Remove displayName itself from matchAliases to avoid redundancy
    const filteredAliases = Array.from(aliases).filter(
      a => normalizeDescription(a) !== normalizeDescription(displayName),
    );

    const newRuleId = addRecurringTransaction({
      description: displayName,
      amount,
      currency: newCurrency,
      type: newType,
      frequency: newFrequency,
      startDate: newStartDate || transaction.date,
      endDate: newEndDate || undefined,
      category: transaction.category,
      projectId: transaction.projectId,
      estimateBudgetId: transaction.estimateBudgetId,
      accountId: transaction.accountId,
      matchAliases: filteredAliases.length > 0 ? filteredAliases : undefined,
      variableAmount: newVariableAmount,
    });

    const renamed = normalizeDescription(transaction.description) !== normalizeDescription(displayName);
    updateTransaction({
      ...transaction,
      description: displayName,
      originalDescription: renamed
        ? (transaction.originalDescription || transaction.description)
        : transaction.originalDescription,
      recurringId: newRuleId,
    });

    let retroCount = 0;
    if (applyRetroCreate && retroMatchesCreate.length > 0) {
      for (const m of retroMatchesCreate) {
        const mRenamed = normalizeDescription(m.description) !== normalizeDescription(displayName);
        updateTransaction({
          ...m,
          description: displayName,
          originalDescription: mRenamed ? (m.originalDescription || m.description) : m.originalDescription,
          recurringId: newRuleId,
          category: m.category || transaction.category,
          projectId: m.projectId || transaction.projectId,
        });
        retroCount++;
      }
    }

    toast.success(
      retroCount > 0
        ? `Created "${displayName}" recurring rule & linked ${retroCount + 1} transactions`
        : `Created "${displayName}" recurring rule & linked transaction`,
    );
    onOpenChange(false);
  };

  const handleLinkToExisting = () => {
    if (!transaction || !selectedRule) {
      toast.error('Please select a recurring transaction.');
      return;
    }

    // Optionally save rawTxName as a match alias on the selected rule
    if (saveAliasOnRule && rawTxName && !rawAliasAlreadyOnSelectedRule) {
      const updatedAliases = Array.from(
        new Set([...(selectedRule.matchAliases ?? []), rawTxName]),
      );
      updateRecurringTransaction({
        ...selectedRule,
        matchAliases: updatedAliases,
      });
    }

    const shouldRename =
      renameToRule &&
      normalizeDescription(transaction.description) !== normalizeDescription(selectedRule.description);

    updateTransaction({
      ...transaction,
      description: shouldRename ? selectedRule.description : transaction.description,
      originalDescription: shouldRename
        ? (transaction.originalDescription || transaction.description)
        : transaction.originalDescription,
      recurringId: selectedRule.id,
      category: transaction.category || selectedRule.category,
      projectId: transaction.projectId || selectedRule.projectId,
      estimateBudgetId: transaction.estimateBudgetId || selectedRule.estimateBudgetId,
      accountId: transaction.accountId || selectedRule.accountId,
    });

    let retroCount = 0;
    if (applyRetroExisting && retroMatchesExisting.length > 0) {
      for (const m of retroMatchesExisting) {
        const mRenamed =
          renameToRule &&
          normalizeDescription(m.description) !== normalizeDescription(selectedRule.description);
        updateTransaction({
          ...m,
          description: mRenamed ? selectedRule.description : m.description,
          originalDescription: mRenamed ? (m.originalDescription || m.description) : m.originalDescription,
          recurringId: selectedRule.id,
          category: m.category || selectedRule.category,
          projectId: m.projectId || selectedRule.projectId,
          estimateBudgetId: m.estimateBudgetId || selectedRule.estimateBudgetId,
          accountId: m.accountId || selectedRule.accountId,
        });
        retroCount++;
      }
    }

    toast.success(
      retroCount > 0
        ? `Linked ${retroCount + 1} transactions to "${selectedRule.description}"`
        : `Linked transaction to "${selectedRule.description}"`,
    );
    onOpenChange(false);
  };

  const handleUnlink = () => {
    if (!transaction) return;
    const restoredDesc =
      restoreOriginalOnUnlink && transaction.originalDescription
        ? transaction.originalDescription
        : transaction.description;

    updateTransaction({
      ...transaction,
      description: restoredDesc,
      originalDescription: restoreOriginalOnUnlink ? undefined : transaction.originalDescription,
      recurringId: undefined,
    });
    toast.success('Unlinked transaction from recurring rule');
    onOpenChange(false);
  };

  if (!transaction) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Repeat className="h-5 w-5 text-primary" />
            {currentlyLinkedRule ? 'Manage Recurring Link' : 'Make or Link Recurring'}
          </DialogTitle>
          <DialogDescription>
            Link <strong>{transaction.description}</strong> ({formatCurrency(transaction.amount, transaction.currency)} · {formatDisplayDate(transaction.date)}) to a recurring rule so future projections stay accurate and scraped charges match automatically.
          </DialogDescription>
        </DialogHeader>

        {/* Currently linked banner */}
        {currentlyLinkedRule && (
          <div className="rounded-lg border bg-primary/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm">
                <span className="text-muted-foreground">Currently linked to: </span>
                <span className="font-semibold">{currentlyLinkedRule.description}</span>
                <span className="text-xs text-muted-foreground ml-1.5 capitalize">
                  ({currentlyLinkedRule.frequency} · {formatCurrency(currentlyLinkedRule.amount, currentlyLinkedRule.currency)})
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={handleUnlink} className="gap-1.5 shrink-0">
                <Unlink className="h-3.5 w-3.5" /> Unlink
              </Button>
            </div>
            {transaction.originalDescription && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="restore-orig-name"
                  checked={restoreOriginalOnUnlink}
                  onCheckedChange={(c) => setRestoreOriginalOnUnlink(!!c)}
                />
                <Label htmlFor="restore-orig-name" className="text-xs text-muted-foreground cursor-pointer">
                  Restore original scraped name “{transaction.originalDescription}” when unlinking
                </Label>
              </div>
            )}
          </div>
        )}

        <Tabs value={mode} onValueChange={(v) => setMode(v as 'create' | 'existing')}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="create" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Create New Recurring
            </TabsTrigger>
            <TabsTrigger value="existing" className="gap-1.5">
              <Link2 className="h-3.5 w-3.5" /> Link to Existing ({recurringTransactions.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: CREATE NEW */}
          <TabsContent value="create" className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="lr-new-desc">Display Name (rename if needed)</Label>
              <Input
                id="lr-new-desc"
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="e.g. Train subscription"
              />
              {rawTxName && normalizeDescription(newDesc) !== normalizeDescription(rawTxName) && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Info className="h-3 w-3 text-muted-foreground shrink-0" />
                  “{rawTxName}” will be saved as a match alias so future scrapes auto-rename to “{newDesc.trim() || '...'}”.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="lr-new-amount">Amount</Label>
                <MathInput
                  id="lr-new-amount"
                  value={newAmount}
                  onValueChange={setNewAmount}
                  placeholder="0.00"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="lr-new-currency">Currency</Label>
                <Select value={newCurrency} onValueChange={(v) => setNewCurrency(v as Currency)}>
                  <SelectTrigger id="lr-new-currency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map(c => (
                      <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="lr-new-freq">Frequency</Label>
                <Select value={newFrequency} onValueChange={(v) => setNewFrequency(v as RecurrenceFrequency)}>
                  <SelectTrigger id="lr-new-freq"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="fortnightly">Fortnightly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="lr-new-type">Type</Label>
                <Select value={newType} onValueChange={(v) => setNewType(v as TransactionType)}>
                  <SelectTrigger id="lr-new-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="revenue">Revenue</SelectItem>
                    <SelectItem value="investment">Investment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="lr-new-start">Start Date</Label>
                <DatePicker id="lr-new-start" rangeStart={newStartDate} rangeEnd={newEndDate} value={newStartDate} onChange={v => setNewStartDate(v)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lr-new-end">End Date (optional)</Label>
                <DatePicker id="lr-new-end" clearable minDate={newStartDate || undefined} rangeStart={newStartDate} rangeEnd={newEndDate} defaultMonth={newStartDate} value={newEndDate} onChange={v => setNewEndDate(v)} />
              </div>
            </div>

            {/* Match Aliases */}
            <div className="space-y-2 rounded-md border p-3 bg-muted/20">
              <Label className="text-xs font-medium">Match Aliases (scraped names that map here)</Label>
              <div className="flex flex-wrap gap-1.5">
                {newAliases.map(alias => (
                  <Badge key={alias} variant="secondary" className="gap-1 text-xs">
                    {alias}
                    <button
                      type="button"
                      onClick={() => removeAliasChip(alias)}
                      className="hover:text-destructive"
                      aria-label={`Remove alias ${alias}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
                {newAliases.length === 0 && (
                  <span className="text-xs text-muted-foreground">Matches by display name</span>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  value={aliasInput}
                  onChange={e => setAliasInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addAliasChip();
                    }
                  }}
                  placeholder="Add scraped merchant name (e.g. SBB CFF FFS)"
                  className="h-8 text-xs"
                />
                <Button type="button" variant="outline" size="sm" onClick={addAliasChip} className="h-8">
                  Add
                </Button>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="lr-var-amt"
                  checked={newVariableAmount}
                  onCheckedChange={(c) => setNewVariableAmount(!!c)}
                />
                <Label htmlFor="lr-var-amt" className="text-xs text-muted-foreground cursor-pointer">
                  Variable amount — match alias regardless of amount (default requires within ±10%)
                </Label>
              </div>
            </div>

            {/* Retroactive checkbox */}
            {retroMatchesCreate.length > 0 && (
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-1.5">
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="lr-retro-create"
                    checked={applyRetroCreate}
                    onCheckedChange={(c) => setApplyRetroCreate(!!c)}
                    className="mt-0.5"
                  />
                  <div className="space-y-1">
                    <Label htmlFor="lr-retro-create" className="text-xs font-medium cursor-pointer">
                      Also link & rename {retroMatchesCreate.length} matching past transaction{retroMatchesCreate.length > 1 ? 's' : ''}
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      {retroMatchesCreate.slice(0, 3).map(m => `${m.description} (${formatDisplayDate(m.date)}, ${formatCurrency(m.amount, m.currency)})`).join(' · ')}
                      {retroMatchesCreate.length > 3 ? ` · +${retroMatchesCreate.length - 3} more` : ''}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={handleCreateAndLink} className="gap-1.5">
                <Repeat className="h-4 w-4" /> Create & Link
              </Button>
            </DialogFooter>
          </TabsContent>

          {/* TAB 2: LINK TO EXISTING */}
          <TabsContent value="existing" className="space-y-4 pt-2">
            {recurringTransactions.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                No recurring transactions yet. Switch to <strong>Create New Recurring</strong> to set one up on the spot.
              </div>
            ) : (
              <>
                <Input
                  value={ruleSearch}
                  onChange={e => setRuleSearch(e.target.value)}
                  placeholder="Search recurring rules…"
                  className="h-8 text-sm"
                />

                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {sortedRules.map(rt => {
                    const isSelected = rt.id === selectedRuleId;
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => setSelectedRuleId(rt.id)}
                        className={cn(
                          'w-full text-left rounded-md border p-2.5 transition-colors flex items-center justify-between gap-2',
                          isSelected
                            ? 'border-primary bg-primary/10'
                            : 'hover:bg-muted/50',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-sm truncate">{rt.description}</span>
                            {rt.type !== transaction.type && (
                              <Badge variant="outline" className="text-[11px] capitalize">{rt.type}</Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2">
                            <span className="capitalize">{rt.frequency}</span>
                            {rt.category && <span>· {rt.category}</span>}
                            {rt.matchAliases && rt.matchAliases.length > 0 && (
                              <span>· Aliases: {rt.matchAliases.join(', ')}</span>
                            )}
                          </div>
                        </div>
                        <span className={cn(
                          'text-sm font-medium whitespace-nowrap tabular-nums',
                          rt.type === 'revenue' ? 'text-emerald-700' : rt.type === 'investment' ? 'text-amber-700' : 'text-rose-700',
                        )}>
                          {rt.type === 'revenue' ? '+' : '-'}{formatCurrency(rt.amount, rt.currency)}
                        </span>
                      </button>
                    );
                  })}
                  {sortedRules.length === 0 && (
                    <p className="text-center text-xs text-muted-foreground py-4">No matching recurring rules.</p>
                  )}
                </div>

                {selectedRule && (
                  <div className="space-y-2.5 rounded-md border p-3 bg-muted/20">
                    {normalizeDescription(transaction.description) !== normalizeDescription(selectedRule.description) && (
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="lr-rename-existing"
                          checked={renameToRule}
                          onCheckedChange={(c) => setRenameToRule(!!c)}
                        />
                        <Label htmlFor="lr-rename-existing" className="text-xs cursor-pointer">
                          Rename this transaction to <strong>“{selectedRule.description}”</strong> (keeps “{rawTxName}” as original)
                        </Label>
                      </div>
                    )}

                    {rawTxName && !rawAliasAlreadyOnSelectedRule && (
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="lr-save-alias"
                          checked={saveAliasOnRule}
                          onCheckedChange={(c) => setSaveAliasOnRule(!!c)}
                        />
                        <Label htmlFor="lr-save-alias" className="text-xs cursor-pointer">
                          Save <strong>“{rawTxName}”</strong> as a match alias so future scrapes auto-match
                        </Label>
                      </div>
                    )}

                    {retroMatchesExisting.length > 0 && (
                      <div className="flex items-start gap-2 pt-1 border-t">
                        <Checkbox
                          id="lr-retro-existing"
                          checked={applyRetroExisting}
                          onCheckedChange={(c) => setApplyRetroExisting(!!c)}
                          className="mt-0.5"
                        />
                        <div className="space-y-0.5">
                          <Label htmlFor="lr-retro-existing" className="text-xs font-medium cursor-pointer">
                            Also link & rename {retroMatchesExisting.length} matching past transaction{retroMatchesExisting.length > 1 ? 's' : ''}
                          </Label>
                          <p className="text-[11px] text-muted-foreground">
                            {retroMatchesExisting.slice(0, 3).map(m => `${m.description} (${formatDisplayDate(m.date)}, ${formatCurrency(m.amount, m.currency)})`).join(' · ')}
                            {retroMatchesExisting.length > 3 ? ` · +${retroMatchesExisting.length - 3} more` : ''}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <DialogFooter>
                  <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                  <Button onClick={handleLinkToExisting} disabled={!selectedRule} className="gap-1.5">
                    <Link2 className="h-4 w-4" /> Link Transaction
                  </Button>
                </DialogFooter>
              </>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
