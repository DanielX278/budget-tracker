import { useState, useMemo } from 'react';
import { GitMerge, CalendarClock, Sparkles, ArrowRight, AlertTriangle, Check } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import { normalizeDescription, parseLocalDate } from '@/lib/recurring-matcher';
import {
  buildMergedTransaction,
  findMatchingFutureTransactions,
  formatFutureMatchReason,
  type FutureMatchCandidate,
} from '@/lib/future-matcher';
import type { Transaction } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

interface MergeFutureDialogProps {
  transaction: Transaction | null;
  initialFutureTxId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatDayOffset(incomingDate: string, candidateDate: string): string {
  const inc = parseLocalDate(incomingDate);
  const cand = parseLocalDate(candidateDate);
  if (Number.isNaN(inc.getTime()) || Number.isNaN(cand.getTime())) return '';
  const diff = Math.round((cand.getTime() - inc.getTime()) / 86_400_000);
  if (diff === 0) return 'Same day';
  if (diff > 0) return `+${diff}d`;
  return `${diff}d`;
}

export function MergeFutureDialog({
  transaction,
  initialFutureTxId,
  open,
  onOpenChange,
}: MergeFutureDialogProps) {
  if (!open || !transaction) return null;
  return (
    <MergeFutureDialogInner
      key={`${transaction.id}-${initialFutureTxId ?? ''}`}
      transaction={transaction}
      initialFutureTxId={initialFutureTxId}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

function MergeFutureDialogInner({
  transaction,
  initialFutureTxId,
  open,
  onOpenChange,
}: {
  transaction: Transaction;
  initialFutureTxId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    transactions,
    projects,
    accounts,
    updateTransaction,
    deleteTransaction,
  } = useData();

  const suggestedMatches = useMemo(
    () => findMatchingFutureTransactions(transaction, transactions),
    [transaction, transactions],
  );

  const suggestedById = useMemo(() => {
    const map = new Map<string, FutureMatchCandidate>();
    for (const m of suggestedMatches) {
      map.set(m.transaction.id, m);
    }
    return map;
  }, [suggestedMatches]);

  const [showPaid, setShowPaid] = useState(false);

  const unpaidCandidates = useMemo(() => {
    return transactions
      .filter(t => !t.ignored && !t.paid && t.id !== transaction.id)
      .sort((a, b) => {
        const aMatch = suggestedById.get(a.id);
        const bMatch = suggestedById.get(b.id);
        if (aMatch && !bMatch) return -1;
        if (!aMatch && bMatch) return 1;
        if (aMatch && bMatch) return bMatch.score - aMatch.score;
        const aSameType = a.type === transaction.type ? 0 : 1;
        const bSameType = b.type === transaction.type ? 0 : 1;
        if (aSameType !== bSameType) return aSameType - bSameType;
        return a.date.localeCompare(b.date);
      });
  }, [transactions, transaction.id, transaction.type, suggestedById]);

  // Only scan/sort paid transactions when the user explicitly clicks "Show paid transactions"
  const paidCandidates = useMemo(() => {
    if (!showPaid) return [];
    const incTime = parseLocalDate(transaction.date).getTime();
    return transactions
      .filter(t => !t.ignored && t.paid && t.id !== transaction.id)
      .sort((a, b) => {
        const aSameType = a.type === transaction.type ? 0 : 1;
        const bSameType = b.type === transaction.type ? 0 : 1;
        if (aSameType !== bSameType) return aSameType - bSameType;
        if (!Number.isNaN(incTime)) {
          const aDiff = Math.abs(parseLocalDate(a.date).getTime() - incTime);
          const bDiff = Math.abs(parseLocalDate(b.date).getTime() - incTime);
          if (aDiff !== bDiff) return aDiff - bDiff;
        }
        return b.date.localeCompare(a.date);
      });
  }, [showPaid, transactions, transaction.id, transaction.type, transaction.date]);

  const allCandidates = useMemo(
    () => (showPaid ? [...unpaidCandidates, ...paidCandidates] : unpaidCandidates),
    [showPaid, unpaidCandidates, paidCandidates],
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialFutureTxId && allCandidates.some(c => c.id === initialFutureTxId)) {
      return initialFutureTxId;
    }
    return suggestedMatches[0]?.transaction.id ?? allCandidates[0]?.id ?? '';
  });
  const [search, setSearch] = useState('');
  const [useFutureName, setUseFutureName] = useState(false);
  const [currencyChoice, setCurrencyChoice] = useState<'incoming' | 'matched' | null>(null);

  const handleSelectCandidate = (id: string) => {
    if (id !== selectedId) {
      setSelectedId(id);
      setCurrencyChoice(null);
    }
  };

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allCandidates;
    return allCandidates.filter(c =>
      c.description.toLowerCase().includes(q) ||
      (c.category?.toLowerCase().includes(q) ?? false) ||
      c.amount.toString().includes(q),
    );
  }, [allCandidates, search]);

  const selectedFutureTx = useMemo(
    () => allCandidates.find(c => c.id === selectedId) ?? null,
    [allCandidates, selectedId],
  );

  const hasCurrencyConflict = Boolean(
    selectedFutureTx && selectedFutureTx.currency !== transaction.currency,
  );

  const mergedPreview = useMemo(() => {
    if (!selectedFutureTx) return null;
    return buildMergedTransaction(transaction, selectedFutureTx, {
      useFutureName,
      useFutureAmount: hasCurrencyConflict && currencyChoice === 'matched',
    });
  }, [transaction, selectedFutureTx, useFutureName, hasCurrencyConflict, currencyChoice]);

  const projectById = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projects) m.set(p.id, p.name);
    return m;
  }, [projects]);

  const accountById = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of accounts) m.set(a.id, a.name);
    return m;
  }, [accounts]);

  const namesDiffer = Boolean(
    selectedFutureTx &&
    normalizeDescription(selectedFutureTx.description) !== normalizeDescription(transaction.description),
  );

  const handleMerge = () => {
    if (!selectedFutureTx || !mergedPreview) {
      toast.error('Please select a future transaction to merge with.');
      return;
    }
    if (hasCurrencyConflict && currencyChoice === null) {
      toast.error('Please choose which currency and value to keep.');
      return;
    }
    updateTransaction(mergedPreview);
    deleteTransaction(selectedFutureTx.id);
    toast.success(`Merged with "${selectedFutureTx.description}" & confirmed`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="h-5 w-5 text-primary" />
            Merge with Unpaid Transaction
          </DialogTitle>
          <DialogDescription>
            Combine <strong>{transaction.description}</strong> ({formatCurrency(transaction.amount, transaction.currency)} · {formatDisplayDate(transaction.date)}) with an unpaid planned transaction so it isn&apos;t double-counted.
          </DialogDescription>
        </DialogHeader>

        {allCandidates.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted-foreground space-y-3">
            <CalendarClock className="h-6 w-6 mx-auto opacity-50" />
            <p>{showPaid ? 'No transactions available to merge.' : 'No unpaid transactions available to match.'}</p>
            {!showPaid && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => setShowPaid(true)}
              >
                Show paid transactions
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            <div className="flex items-center gap-2">
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={showPaid ? 'Search unpaid & paid transactions…' : 'Search unpaid transactions…'}
                className="h-8 text-sm flex-1"
              />
              <Button
                type="button"
                variant={showPaid ? 'secondary' : 'outline'}
                size="sm"
                className="h-8 text-xs shrink-0"
                onClick={() => setShowPaid(prev => !prev)}
              >
                {showPaid ? 'Hide paid' : 'Show paid'}
              </Button>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
              {filteredCandidates.map(cand => {
                const isSelected = cand.id === selectedId;
                const matchInfo = suggestedById.get(cand.id);
                const offsetLabel = formatDayOffset(transaction.date, cand.date);
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => handleSelectCandidate(cand.id)}
                    className={cn(
                      'w-full text-left rounded-md border p-2.5 transition-colors flex items-center justify-between gap-2',
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'hover:bg-muted/50',
                    )}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-medium text-sm truncate">{cand.description}</span>
                        {matchInfo && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-0.5 bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                            <Sparkles className="h-2.5 w-2.5" />
                            Suggested
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {cand.paid ? 'Paid' : 'Unpaid'}
                        </Badge>
                        {cand.type !== transaction.type && (
                          <Badge variant="outline" className="text-[10px] capitalize">{cand.type}</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{formatDisplayDate(cand.date)}{offsetLabel ? ` (${offsetLabel})` : ''}</span>
                        {cand.category && <span>· {cand.category}</span>}
                        {cand.projectId && projectById.get(cand.projectId) && (
                          <span>· {projectById.get(cand.projectId)}</span>
                        )}
                      </div>
                      {matchInfo && matchInfo.reasons.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {matchInfo.reasons.map(reason => (
                            <span
                              key={reason}
                              className="text-[10px] px-1.5 py-0 rounded bg-muted text-muted-foreground"
                            >
                              {formatFutureMatchReason(reason)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className={cn(
                      'text-sm font-medium whitespace-nowrap',
                      cand.type === 'revenue' ? 'text-green-600' : cand.type === 'investment' ? 'text-yellow-600' : 'text-red-600',
                    )}>
                      {cand.type === 'revenue' ? '+' : '-'}{formatCurrency(cand.amount, cand.currency)}
                    </span>
                  </button>
                );
              })}
              {filteredCandidates.length === 0 && (
                <p className="text-center text-xs text-muted-foreground py-4">
                  {showPaid ? 'No matching transactions.' : 'No matching unpaid transactions.'}
                </p>
              )}
            </div>

            {selectedFutureTx && mergedPreview && (
              <div className="space-y-3 pt-3 border-t border-border/60">
                {hasCurrencyConflict && (
                  <div className="space-y-2 rounded-lg border border-amber-300/80 bg-amber-50/80 p-2.5 dark:border-amber-800/70 dark:bg-amber-950/40">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      Currency conflict ({transaction.currency} vs {selectedFutureTx.currency}) — choose which value to keep:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrencyChoice('incoming')}
                        className={cn(
                          'min-w-0 text-left rounded-md border p-2 transition-colors bg-background cursor-pointer',
                          currencyChoice === 'incoming'
                            ? 'border-primary ring-1 ring-primary bg-primary/5'
                            : 'hover:bg-muted/50',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            Incoming
                          </span>
                          {currencyChoice === 'incoming' && <Check className="h-3 w-3 text-primary shrink-0" />}
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatCurrency(transaction.amount, transaction.currency)}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate" title={transaction.description}>
                          {transaction.description}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrencyChoice('matched')}
                        className={cn(
                          'min-w-0 text-left rounded-md border p-2 transition-colors bg-background cursor-pointer',
                          currencyChoice === 'matched'
                            ? 'border-primary ring-1 ring-primary bg-primary/5'
                            : 'hover:bg-muted/50',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            Matched
                          </span>
                          {currencyChoice === 'matched' && <Check className="h-3 w-3 text-primary shrink-0" />}
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatCurrency(selectedFutureTx.amount, selectedFutureTx.currency)}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate" title={selectedFutureTx.description}>
                          {selectedFutureTx.description}
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {namesDiffer && (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="mf-use-future-name"
                      checked={useFutureName}
                      onCheckedChange={(c) => setUseFutureName(!!c)}
                    />
                    <Label htmlFor="mf-use-future-name" className="text-xs cursor-pointer">
                      Use matched name <strong>“{selectedFutureTx.description}”</strong> (keeps “{transaction.originalDescription || transaction.description}” as original)
                    </Label>
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div className="font-medium text-muted-foreground flex items-center gap-1">
                    <ArrowRight className="h-3 w-3 text-primary" />
                    Resulting confirmed transaction
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md bg-muted/40 px-3 py-2">
                    <div>
                      <span className="text-muted-foreground">Name: </span>
                      <span className="font-medium">{mergedPreview.description}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Amount: </span>
                      {hasCurrencyConflict && currencyChoice === null ? (
                        <span className="font-medium italic text-amber-700 dark:text-amber-400">Choose above…</span>
                      ) : (
                        <span className="font-medium tabular-nums">{formatCurrency(mergedPreview.amount, mergedPreview.currency)}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Date: </span>
                      <span className="font-medium">{formatDisplayDate(mergedPreview.date)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Category: </span>
                      <span className="font-medium">{mergedPreview.category || 'None'}</span>
                    </div>
                    {mergedPreview.projectId && (
                      <div>
                        <span className="text-muted-foreground">Project: </span>
                        <span className="font-medium">{projectById.get(mergedPreview.projectId) ?? 'Linked'}</span>
                      </div>
                    )}
                    {mergedPreview.accountId && (
                      <div>
                        <span className="text-muted-foreground">Account: </span>
                        <span className="font-medium">{accountById.get(mergedPreview.accountId) ?? 'Linked'}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    The matched {selectedFutureTx.paid ? 'paid' : 'unpaid'} entry “{selectedFutureTx.description}” ({formatDisplayDate(selectedFutureTx.date)}) will be removed.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={handleMerge}
            disabled={!selectedFutureTx || (hasCurrencyConflict && currencyChoice === null)}
            className="gap-1.5"
          >
            <GitMerge className="h-4 w-4" /> Merge & Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
