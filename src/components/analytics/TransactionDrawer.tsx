import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Pencil, Trash2, EyeOff, RotateCcw, FolderOpen, Sparkles } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import type {
  Transaction, ProjectItem, RecurringTransaction,
  Currency, TransactionType,
} from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  useRecentlySettled,
} from '@/lib/expense-status';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { TransactionFormDialog } from '@/components/transactions/TransactionFormDialog';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import {
  evaluateMathExpression,
  cn,
  formatDisplayDate,
  sortTransactionsDesc,
  sortProjectItemsDesc,
} from '@/lib/utils';
import { toast } from 'sonner';

export interface DrawerForecastNote {
  label: string;
  amount: number;
  description: string;
}

export interface DrawerPayload {
  title: string;
  subtitle?: string;
  transactions: Transaction[];
  projectItems: ProjectItem[];
  recurring: RecurringTransaction[];
  forecastNote?: DrawerForecastNote;
}

interface Props {
  open: boolean;
  onClose: () => void;
  payload: DrawerPayload | null;
}

export function TransactionDrawer({ open, onClose, payload }: Props) {
  const {
    transactions, projectItems, recurringTransactions,
    updateTransaction, deleteTransaction,
    updateProjectItem, deleteProjectItem,
    projects, baseCurrency,
  } = useData();

  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [editPi, setEditPi] = useState<ProjectItem | null>(null);
  const { settledIds, triggerIfSettling } = useRecentlySettled();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // Focus the close button so keyboard users land inside the dialog immediately
      requestAnimationFrame(() => closeBtnRef.current?.focus());
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  // Re-derive payload contents from latest store so edits reflect immediately, sorted newest-first.
  const livePayload = payload
    ? {
      ...payload,
      transactions: sortTransactionsDesc(
        payload.transactions
          .map(t => transactions.find(x => x.id === t.id))
          .filter((t): t is Transaction => !!t),
      ),
      projectItems: sortProjectItemsDesc(
        payload.projectItems
          .map(p => projectItems.find(x => x.id === p.id))
          .filter((p): p is ProjectItem => !!p),
      ),
      recurring: payload.recurring
        .map(r => recurringTransactions.find(x => x.id === r.id))
        .filter((r): r is RecurringTransaction => !!r),
    }
    : null;

  // Close drawer on Esc
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const togglePaid = useCallback((tx: Transaction) => {
    triggerIfSettling(tx.id, tx.paid);
    updateTransaction({ ...tx, paid: !tx.paid });
    toast.success(tx.paid ? 'Marked unpaid' : 'Marked paid');
  }, [updateTransaction, triggerIfSettling]);

  const togglePiPaid = useCallback((pi: ProjectItem) => {
    triggerIfSettling(pi.id, pi.paid);
    updateProjectItem({ ...pi, paid: !pi.paid });
    toast.success(pi.paid ? 'Marked unpaid' : 'Marked paid');
  }, [updateProjectItem, triggerIfSettling]);

  const toggleIgnored = useCallback((tx: Transaction) => {
    updateTransaction({ ...tx, ignored: !tx.ignored });
    toast.success(tx.ignored ? 'Restored' : 'Ignored');
  }, [updateTransaction]);

  const handleDelete = useCallback((tx: Transaction) => {
    deleteTransaction(tx.id);
    toast.success('Transaction deleted');
  }, [deleteTransaction]);

  const handleDeletePi = useCallback((pi: ProjectItem) => {
    deleteProjectItem(pi.id);
    toast.success('Item deleted');
  }, [deleteProjectItem]);

  if (!open || !livePayload) return null;

  const totalRevenue = [...livePayload.transactions, ...livePayload.projectItems]
    .filter(x => x.type === 'revenue')
    .reduce((s, x) => s + convertCurrency(x.amount, x.currency, baseCurrency), 0);
  const totalExpense = [...livePayload.transactions, ...livePayload.projectItems]
    .filter(x => x.type === 'expense')
    .reduce((s, x) => s + convertCurrency(x.amount, x.currency, baseCurrency), 0);
  const totalInvestment = [...livePayload.transactions, ...livePayload.projectItems]
    .filter(x => x.type === 'investment')
    .reduce((s, x) => s + convertCurrency(x.amount, x.currency, baseCurrency), 0);

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm animate-in fade-in-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-drawer-title"
        className={cn(
          'fixed right-0 top-0 z-50 h-full w-full sm:w-[480px] bg-background border-l shadow-2xl',
          'flex flex-col animate-in slide-in-from-right duration-200',
        )}
      >
        <div className="flex items-start justify-between px-5 py-4 border-b">
          <div className="min-w-0">
            <h2 id="transaction-drawer-title" className="text-base font-semibold truncate">{livePayload.title}</h2>
            {livePayload.subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5">{livePayload.subtitle}</p>
            )}
          </div>
          <Button
            ref={closeBtnRef}
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close details drawer"
            className="-mr-2 shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Totals strip */}
        <div className="grid grid-cols-3 divide-x border-b text-center tabular-nums">
          <div className="px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Revenue</div>
            <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(totalRevenue, baseCurrency)}
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Expense</div>
            <div className="text-sm font-semibold text-red-600 dark:text-red-400">
              {formatCurrency(totalExpense, baseCurrency)}
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Investment</div>
            <div className="text-sm font-semibold text-amber-600 dark:text-amber-400">
              {formatCurrency(totalInvestment, baseCurrency)}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-5">
          {/* Transactions */}
          {livePayload.transactions.length > 0 && (
            <Section title="Transactions" count={livePayload.transactions.length}>
              {livePayload.transactions.map(tx => {
                const projectName = tx.projectId ? projects.find(p => p.id === tx.projectId)?.name || 'Project' : undefined;
                return (
                  <Row
                    key={tx.id}
                    paid={tx.paid}
                    ignored={tx.ignored}
                    date={tx.date}
                    justSettled={settledIds.has(tx.id)}
                    onTogglePaid={() => togglePaid(tx)}
                    onEdit={() => setEditTx(tx)}
                    onDelete={() => handleDelete(tx)}
                    onToggleIgnored={() => toggleIgnored(tx)}
                    type={tx.type}
                    description={tx.description}
                    originalDescription={tx.originalDescription}
                    meta={
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span>{formatDisplayDate(tx.date)}</span>
                        {tx.category && <span>· {tx.category}</span>}
                        {projectName && (
                          <span className="inline-flex items-center gap-1">
                            · <FolderOpen className="h-3 w-3 shrink-0" /> {projectName}
                          </span>
                        )}
                      </span>
                    }
                    amount={tx.amount}
                    currency={tx.currency}
                  />
                );
              })}
            </Section>
          )}

          {/* Project items */}
          {livePayload.projectItems.length > 0 && (
            <Section title="Project items" count={livePayload.projectItems.length}>
              {livePayload.projectItems.map(pi => {
                const proj = projects.find(p => p.id === pi.projectId);
                return (
                  <Row
                    key={pi.id}
                    paid={pi.paid}
                    ignored={pi.ignored}
                    date={pi.date}
                    justSettled={settledIds.has(pi.id)}
                    onTogglePaid={() => togglePiPaid(pi)}
                    onEdit={() => setEditPi(pi)}
                    onDelete={() => handleDeletePi(pi)}
                    type={pi.type}
                    description={pi.description}
                    originalDescription={pi.originalDescription}
                    meta={`${proj?.name ?? 'Project'}${
                      pi.paid && pi.paidDate
                        ? ` · Paid: ${formatDisplayDate(pi.paidDate)}`
                        : pi.date
                        ? ` · Expected: ${formatDisplayDate(pi.date)}`
                        : ''
                    }`}
                    amount={pi.amount}
                    currency={pi.currency}
                  />
                );
              })}
            </Section>
          )}

          {/* Recurring */}
          {livePayload.recurring.length > 0 && (
            <Section title="Recurring" count={livePayload.recurring.length}>
              {livePayload.recurring.map(rt => (
                <div key={rt.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <TypeBadge type={rt.type} showIcon={false} className="text-[10px] px-1.5 py-0" />
                      <span className="text-sm font-medium truncate">{rt.description}</span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {rt.frequency} · {rt.category ?? 'Uncategorized'}
                    </div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums whitespace-nowrap">
                    {formatCurrency(rt.amount, rt.currency)}
                  </div>
                </div>
              ))}
            </Section>
          )}

          {/* Forecasted variable spending note */}
          {livePayload.forecastNote && livePayload.forecastNote.amount > 0 && (
            <div className="rounded-lg border border-blue-500/25 bg-blue-500/[0.06] px-3.5 py-3 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  {livePayload.forecastNote.label}
                </span>
                <span className="font-semibold tabular-nums text-red-600 dark:text-red-400">
                  -{formatCurrency(livePayload.forecastNote.amount, baseCurrency)}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {livePayload.forecastNote.description}
              </p>
            </div>
          )}

          {livePayload.transactions.length === 0
            && livePayload.projectItems.length === 0
            && livePayload.recurring.length === 0
            && !livePayload.forecastNote && (
            <div className="text-center text-muted-foreground py-12 text-sm">
              No items in this bucket.
            </div>
          )}
        </div>
      </aside>

      {/* Edit dialogs */}
      <TransactionFormDialog
        open={Boolean(editTx)}
        onOpenChange={(o) => { if (!o) setEditTx(null); }}
        editingTx={editTx}
        contentClassName="z-[60]"
        overlayClassName="z-[60]"
      />
      {editPi && (
        <EditProjectItemDialog
          pi={editPi}
          onClose={() => setEditPi(null)}
        />
      )}
    </>
  );
}

function Section({
  title, count, children,
}: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between pb-1.5 border-b border-border/60">
        <h3 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">{title}</h3>
        <Badge variant="secondary" className="text-[10px] h-5 tabular-nums">{count}</Badge>
      </div>
      <div className="divide-y divide-border/50">
        {children}
      </div>
    </div>
  );
}

function Row({
  paid, ignored, date, justSettled, type, description, originalDescription, meta, amount, currency,
  onTogglePaid, onEdit, onDelete, onToggleIgnored,
}: {
  paid: boolean;
  ignored?: boolean;
  date?: string;
  justSettled?: boolean;
  type: TransactionType;
  description: string;
  originalDescription?: string;
  meta?: React.ReactNode;
  amount: number;
  currency: Currency;
  onTogglePaid: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleIgnored?: () => void;
}) {
  const sign = type === 'revenue' ? '+' : '-';
  const colorClass = type === 'revenue'
    ? 'text-emerald-600 dark:text-emerald-400'
    : type === 'investment' ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400';

  return (
    <div
      className={cn(
        'flex items-center gap-2.5 -ml-3.5 pl-3.5 pr-1.5 py-2.5 group hover:bg-muted/40 transition-colors rounded-md',
        getExpenseRowStatusClasses({ paid, date, ignored, justSettled }),
        ignored && 'opacity-60',
      )}
    >
      <PaidStatusToggle
        paid={paid}
        date={date}
        ignored={ignored}
        size="sm"
        onToggle={onTogglePaid}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <TypeBadge type={type} showIcon={false} className="text-[10px] px-1.5 py-0 shrink-0" />
          <ExpenseDescription
            description={description}
            originalDescription={originalDescription}
            paid={paid}
            ignored={ignored}
            className="text-sm font-medium"
          />
        </div>
        {meta && <div className="text-xs text-muted-foreground truncate mt-0.5">{meta}</div>}
      </div>
      <div className="text-sm font-semibold tabular-nums whitespace-nowrap">
        <span className={getExpenseAmountClasses({ paid, ignored, colorClass })}>
          {sign}{formatCurrency(amount, currency)}
        </span>
      </div>
      <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
        {onToggleIgnored && (
          <Button variant="ghost" size="icon-xs" onClick={onToggleIgnored} title={ignored ? 'Restore' : 'Ignore'}>
            {ignored ? <RotateCcw className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" onClick={onEdit} title="Edit">
          <Pencil className="h-3 w-3" />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={onDelete} title="Delete" className="hover:text-destructive">
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

// ─── Edit project item dialog ───────────────────────────────────────

function EditProjectItemDialog({ pi, onClose }: { pi: ProjectItem; onClose: () => void }) {
  const { updateProjectItem, categories, projectCategoriesEnabled } = useData();
  const existingCategories = categories.map((c) => c.name).filter(Boolean);
  const [form, setForm] = useState({
    description: pi.description,
    amount: String(pi.amount),
    currency: pi.currency,
    type: pi.type,
    paid: pi.paid,
    paidDate: pi.paidDate ?? '',
    date: pi.date ?? '',
    category: pi.category ?? '',
  });

  const save = () => {
    const amt = evaluateMathExpression(form.amount);
    if (!form.description.trim() || isNaN(amt)) {
      toast.error('Please enter a valid amount and description');
      return;
    }
    updateProjectItem({
      ...pi,
      description: form.description.trim(),
      amount: amt,
      currency: form.currency,
      type: form.type,
      paid: form.paid,
      paidDate: form.paidDate || undefined,
      date: form.date || undefined,
      category: form.category.trim() || undefined,
    });
    toast.success('Item updated');
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="z-[60]" overlayClassName="z-[60]">
        <DialogHeader>
          <DialogTitle>Edit Project Item</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="drawer-pi-desc">Description</Label>
            <Input id="drawer-pi-desc" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="drawer-pi-type">Type</Label>
              <Select value={form.type} onValueChange={(v) => setForm(f => ({ ...f, type: v as TransactionType }))}>
                <SelectTrigger id="drawer-pi-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Expense</SelectItem>
                  <SelectItem value="revenue">Revenue</SelectItem>
                  <SelectItem value="investment">Investment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drawer-pi-date">Date / Expected date</Label>
              <Input id="drawer-pi-date" type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
          </div>
          {projectCategoriesEnabled && (
            <div className="space-y-1.5">
              <Label>Category (optional)</Label>
              <CategoryCell
                triggerVariant="field"
                allowProjectLink={false}
                category={form.category || undefined}
                onSelect={(cat) => setForm(f => ({ ...f, category: cat || '' }))}
                existingCategories={existingCategories}
                suppressToast
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="drawer-pi-paid-date">Paid date</Label>
              <Input id="drawer-pi-paid-date" type="date" value={form.paidDate} onChange={e => setForm(f => ({ ...f, paidDate: e.target.value }))} />
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Checkbox id="edit-pi-paid" checked={form.paid} onCheckedChange={(c) => setForm(f => ({ ...f, paid: !!c }))} />
              <Label htmlFor="edit-pi-paid" className="cursor-pointer">Paid</Label>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="drawer-pi-amount">Amount</Label>
              <MathInput id="drawer-pi-amount" value={form.amount} onValueChange={(v) => setForm(f => ({ ...f, amount: v }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drawer-pi-currency">Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm(f => ({ ...f, currency: v as Currency }))}>
                <SelectTrigger id="drawer-pi-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
