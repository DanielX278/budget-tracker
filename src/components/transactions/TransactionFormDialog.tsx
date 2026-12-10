import { useState, useMemo, useCallback } from 'react';
import { useData } from '@/contexts/DataContext';
import type { Currency, Transaction, TransactionType } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { evaluateMathExpression } from '@/lib/utils';
import { formatTransferAccounts } from '@/lib/transfer-utils';
import { toast } from 'sonner';

interface TransactionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTx?: Transaction | null;
  confirmNeedsReviewOnSave?: boolean;
  contentClassName?: string;
  overlayClassName?: string;
}

export function TransactionFormDialog({
  open,
  onOpenChange,
  editingTx = null,
  confirmNeedsReviewOnSave = false,
  contentClassName,
  overlayClassName,
}: TransactionFormDialogProps) {
  if (!open) return null;

  return (
    <TransactionFormDialogInner
      key={editingTx?.id ?? 'new'}
      editingTx={editingTx}
      confirmNeedsReviewOnSave={confirmNeedsReviewOnSave}
      onClose={() => onOpenChange(false)}
      contentClassName={contentClassName}
      overlayClassName={overlayClassName}
    />
  );
}

interface InnerProps {
  editingTx: Transaction | null;
  confirmNeedsReviewOnSave: boolean;
  onClose: () => void;
  contentClassName?: string;
  overlayClassName?: string;
}

function TransactionFormDialogInner({
  editingTx,
  confirmNeedsReviewOnSave,
  onClose,
  contentClassName,
  overlayClassName,
}: InnerProps) {
  const {
    accounts,
    baseCurrency,
    categories,
    addCategory,
    projects,
    addProject,
    projectItems,
    transactions,
    recurringTransactions,
    addTransaction,
    updateTransaction,
  } = useData();

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    categories.forEach((c) => { if (c.name) set.add(c.name); });
    transactions.forEach((t) => { if (t.category) set.add(t.category); });
    recurringTransactions.forEach((rt) => { if (rt.category) set.add(rt.category); });
    return Array.from(set);
  }, [categories, transactions, recurringTransactions]);

  const [form, setForm] = useState<{
    description: string;
    amount: string;
    currency: Currency;
    type: TransactionType;
    date: string;
    paid: boolean;
    category: string;
    projectId?: string;
    estimateBudgetId?: string;
    accountId?: string;
    toAccountId?: string;
  }>(() => ({
    description: editingTx?.description ?? '',
    amount: editingTx ? String(editingTx.amount) : '',
    currency: editingTx?.currency ?? baseCurrency,
    type: editingTx?.type ?? 'expense',
    date: editingTx?.date ?? new Date().toISOString().split('T')[0],
    paid: editingTx?.paid ?? false,
    category: editingTx?.category ?? '',
    projectId: editingTx?.projectId,
    estimateBudgetId: editingTx?.estimateBudgetId,
    accountId: editingTx?.accountId,
    toAccountId: editingTx?.toAccountId,
  }));

  const handleSubmit = useCallback(() => {
    const amount = evaluateMathExpression(form.amount);
    const isTransfer = form.type === 'transfer';
    const isInvestment = form.type === 'investment';

    if (isTransfer) {
      if (!form.accountId || !form.toAccountId) {
        toast.error('Please select both From and To accounts for a transfer');
        return;
      }
      if (form.accountId === form.toAccountId) {
        toast.error('From and To accounts must be different');
        return;
      }
    }
    if (isInvestment && form.accountId && form.toAccountId && form.accountId === form.toAccountId) {
      toast.error('From and To accounts must be different');
      return;
    }

    const resolvedDescription =
      form.description.trim() ||
      (isTransfer
        ? formatTransferAccounts({ accountId: form.accountId, toAccountId: form.toAccountId }, accountById)
        : '');

    if (!resolvedDescription || isNaN(amount)) {
      toast.error('Please enter a valid description and amount (e.g. 100 or 50+50)');
      return;
    }

    const payload = {
      description: resolvedDescription,
      amount,
      currency: form.currency,
      type: form.type,
      date: form.date,
      paid: form.paid,
      category: form.category.trim() || undefined,
      projectId: form.projectId || undefined,
      estimateBudgetId: form.projectId ? form.estimateBudgetId || undefined : undefined,
      accountId: form.accountId || undefined,
      toAccountId: isTransfer || isInvestment ? form.toAccountId : undefined,
    };

    if (editingTx) {
      const shouldConfirm = confirmNeedsReviewOnSave && editingTx.needsReview;
      updateTransaction({
        ...editingTx,
        ...payload,
        needsReview: shouldConfirm ? false : editingTx.needsReview,
      });
      toast.success(shouldConfirm ? 'Transaction saved & confirmed' : 'Transaction updated');
    } else {
      addTransaction(payload);
      toast.success('Transaction added');
    }
    onClose();
  }, [form, editingTx, confirmNeedsReviewOnSave, accountById, updateTransaction, addTransaction, onClose]);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={contentClassName} overlayClassName={overlayClassName}>
        <DialogHeader>
          <DialogTitle>{editingTx ? 'Edit Transaction' : 'Add Transaction'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tx-form-desc">
              Description {form.type === 'transfer' ? '(optional)' : ''}
            </Label>
            <Input
              id="tx-form-desc"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder={form.type === 'transfer' ? 'Defaults to From → To' : undefined}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="tx-form-type">Type</Label>
              <Select
                value={form.type}
                onValueChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    type: v as TransactionType,
                    toAccountId: v === 'transfer' || v === 'investment' ? f.toAccountId : undefined,
                  }))
                }
              >
                <SelectTrigger id="tx-form-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Expense</SelectItem>
                  <SelectItem value="revenue">Revenue</SelectItem>
                  <SelectItem value="investment">Investment</SelectItem>
                  <SelectItem value="transfer">Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label>Category (optional)</Label>
              <CategoryCell
                triggerVariant="field"
                category={form.category || undefined}
                onSelect={(cat) => setForm((f) => ({ ...f, category: cat || '' }))}
                existingCategories={existingCategories}
                projectId={form.projectId}
                estimateBudgetId={form.estimateBudgetId}
                description={form.description}
                onLinkToProject={(projectId, projectName, estimateBudgetId) => {
                  if (!categories.some((c) => c.name.toLowerCase() === projectName.toLowerCase())) {
                    addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
                  }
                  setForm((f) => ({ ...f, category: projectName, projectId, estimateBudgetId }));
                }}
                suppressToast
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="tx-form-amount">Amount</Label>
              <MathInput
                id="tx-form-amount"
                value={form.amount}
                onValueChange={(val) => setForm((f) => ({ ...f, amount: val }))}
                placeholder="0.00 or e.g. 10+5"
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="tx-form-currency">Currency</Label>
              <Select
                value={form.currency}
                onValueChange={(v) => setForm((f) => ({ ...f, currency: v as Currency }))}
              >
                <SelectTrigger id="tx-form-currency">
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

          <div className="grid grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="tx-form-date">Date</Label>
              <Input
                id="tx-form-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              />
            </div>
            <div className="flex items-center gap-2 h-9">
              <Checkbox
                id="tx-form-paid"
                checked={form.paid}
                onCheckedChange={(c) => setForm((f) => ({ ...f, paid: Boolean(c) }))}
              />
              <Label htmlFor="tx-form-paid" className="cursor-pointer">
                Already paid
              </Label>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-form-project">Project / Estimate (optional)</Label>
            <ProjectCell
              id="tx-form-project"
              triggerVariant="field"
              projectId={form.projectId}
              estimateBudgetId={form.estimateBudgetId}
              projects={projects}
              projectItems={projectItems}
              onSelect={(projectId, estimateBudgetId) =>
                setForm((f) => ({ ...f, projectId, estimateBudgetId }))
              }
              onCreateProject={(name) => addProject({ name })}
              placeholder="None"
              suppressToast
            />
          </div>

          {form.type === 'transfer' || form.type === 'investment' ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="tx-form-from-account">
                    {form.type === 'investment' ? 'From Account (optional)' : 'From Account'}
                  </Label>
                  <Select
                    value={form.accountId || 'none'}
                    onValueChange={(v) => setForm((f) => ({ ...f, accountId: v === 'none' ? undefined : v }))}
                  >
                    <SelectTrigger id="tx-form-from-account">
                      <SelectValue
                        placeholder={form.type === 'investment' ? 'Overall funds (none)' : 'Source account'}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {form.type === 'investment' ? 'Overall funds (none)' : 'Select account...'}
                      </SelectItem>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="tx-form-to-account">
                    {form.type === 'investment' ? 'To Account (optional)' : 'To Account'}
                  </Label>
                  <Select
                    value={form.toAccountId || 'none'}
                    onValueChange={(v) => setForm((f) => ({ ...f, toAccountId: v === 'none' ? undefined : v }))}
                  >
                    <SelectTrigger id="tx-form-to-account">
                      <SelectValue
                        placeholder={form.type === 'investment' ? 'External / none' : 'Destination account'}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {form.type === 'investment' ? 'External / none' : 'Select account...'}
                      </SelectItem>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {form.type === 'investment' && (
                <p className="text-xs text-muted-foreground">
                  {form.accountId && form.toAccountId
                    ? `Moves funds from ${accountById.get(form.accountId)?.name ?? 'source'} to ${accountById.get(form.toAccountId)?.name ?? 'destination'}.`
                    : form.accountId
                      ? `Subtracts from ${accountById.get(form.accountId)?.name ?? 'source'} (external investment).`
                      : form.toAccountId
                        ? `Subtracts from overall funds and adds to ${accountById.get(form.toAccountId)?.name ?? 'destination'}.`
                        : 'Subtracts from overall funds (external investment).'}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="tx-form-account">Account (optional)</Label>
              <Select
                value={form.accountId || 'none'}
                onValueChange={(v) => setForm((f) => ({ ...f, accountId: v === 'none' ? undefined : v }))}
              >
                <SelectTrigger id="tx-form-account">
                  <SelectValue placeholder="Select an account" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit}>
            {editingTx
              ? confirmNeedsReviewOnSave && editingTx.needsReview
                ? 'Save & Confirm'
                : 'Save Changes'
              : 'Add Transaction'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
