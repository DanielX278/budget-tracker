import { useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, EyeOff, Eye } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import type { Account, Currency } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyLedgerArt } from '@/components/ui/SpotIllustrations';
import { toast } from 'sonner';
import { cn, evaluateMathExpression } from '@/lib/utils';
import { MathInput } from '@/components/ui/MathInput';
import { AccountsBreakdown } from './AccountsBreakdown';

export function AccountsManager() {
  const { accounts, addAccount, updateAccount, deleteAccount, addTransaction, reconcileAllPaid, baseCurrency, ratesVersion } = useData();
  const projection = useProjection();

  // Sort accounts highest base-currency balance first (matching AccountsBreakdown above)
  const sortedAccounts = useMemo(() => {
    void ratesVersion;
    return [...accounts].sort(
      (a, b) =>
        convertCurrency(b.balance, b.currency, baseCurrency) -
        convertCurrency(a.balance, a.currency, baseCurrency),
    );
  }, [accounts, baseCurrency, ratesVersion]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null);

  const [updateAllDialogOpen, setUpdateAllDialogOpen] = useState(false);
  const [updateAllForm, setUpdateAllForm] = useState<Record<string, string>>({});

  const openUpdateAll = useCallback(() => {
    const initialForm: Record<string, string> = {};
    accounts.forEach(a => initialForm[a.id] = a.balance.toString());
    setUpdateAllForm(initialForm);
    setUpdateAllDialogOpen(true);
  }, [accounts]);

  const handleUpdateAllSubmit = useCallback(() => {
    let newActualCashBase = 0;
    const newBalances: Record<string, number> = {};

    for (const account of accounts) {
      const valStr = updateAllForm[account.id];
      const val = evaluateMathExpression(valStr);
      if (isNaN(val)) {
        toast.error(`Please enter a valid amount for ${account.name} (e.g. 100 or 50+50)`);
        return;
      }
      newBalances[account.id] = val;
      if (!account.excludeFromProjection) {
        newActualCashBase += convertCurrency(val, account.currency, baseCurrency);
      }
    }

    const discrepancy = newActualCashBase - projection.currentCash;

    if (Math.abs(discrepancy) > 0.01) {
      addTransaction({
        description: 'Balance Reconciliation',
        amount: Math.abs(discrepancy),
        currency: baseCurrency,
        type: discrepancy > 0 ? 'revenue' : 'expense',
        date: new Date().toISOString().split('T')[0],
        paid: true,
        category: 'Adjustment',
        source: 'manual',
        reconciled: true,
      });
    }

    accounts.forEach(account => {
      const newVal = newBalances[account.id];
      if (newVal !== account.balance) {
        updateAccount({ ...account, balance: newVal });
      }
    });

    reconcileAllPaid();

    toast.success('Accounts updated and cash reconciled');
    setUpdateAllDialogOpen(false);
  }, [accounts, updateAllForm, projection.currentCash, addTransaction, updateAccount, reconcileAllPaid, baseCurrency]);

  const openAdd = useCallback(() => {
    setEditingAccount(null);
    setForm({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
    setDialogOpen(true);
  }, [baseCurrency]);

  const openEdit = useCallback((account: Account) => {
    setEditingAccount(account);
    setForm({
      name: account.name,
      currency: account.currency,
      balance: account.balance.toString(),
      excludeFromProjection: !!account.excludeFromProjection,
    });
    setDialogOpen(true);
  }, []);

  const toggleExcludeAccount = useCallback((account: Account) => {
    const next = !account.excludeFromProjection;
    updateAccount({ ...account, excludeFromProjection: next });
    toast.success(
      next
        ? `"${account.name}" excluded from cash flow projections`
        : `"${account.name}" included in cash flow projections`,
    );
  }, [updateAccount]);

  const handleSubmit = useCallback(() => {
    const balance = evaluateMathExpression(form.balance);
    if (!form.name.trim() || isNaN(balance)) {
      toast.error('Please enter a valid amount (e.g. 100 or 50+50)');
      return;
    }
    if (editingAccount) {
      updateAccount({
        ...editingAccount,
        name: form.name.trim(),
        currency: form.currency,
        balance,
        excludeFromProjection: form.excludeFromProjection,
      });
      toast.success('Account updated');
    } else {
      addAccount({
        name: form.name.trim(),
        currency: form.currency,
        balance,
        excludeFromProjection: form.excludeFromProjection,
      });
      toast.success('Account added');
    }
    setDialogOpen(false);
    setForm({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
    setEditingAccount(null);
  }, [form, editingAccount, addAccount, updateAccount, baseCurrency]);

  const confirmDelete = useCallback(() => {
    if (accountToDelete) {
      deleteAccount(accountToDelete.id);
      toast.success('Account deleted');
      setDeleteDialogOpen(false);
      setAccountToDelete(null);
    }
  }, [accountToDelete, deleteAccount]);

  return (
    <div className="space-y-8">
      {/* Open Editorial Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Accounts</h1>
          <p className="text-sm text-muted-foreground">
            Bank balances, multi-currency holdings, and cash reconciliation
          </p>
        </div>
        <div className="flex items-center gap-2">
          {accounts.length > 0 && (
            <Button variant="secondary" size="sm" onClick={openUpdateAll}>
              <RefreshCw className="h-4 w-4" /> Reconcile Balances
            </Button>
          )}
          <Button size="sm" onClick={openAdd}>
            <Plus className="h-4 w-4" /> Add Account
          </Button>
        </div>
      </div>

      <AccountsBreakdown />

      {/* Editorial Accounts Sheet */}
      <section className="rounded-3xl bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">All accounts</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {accounts.length} account{accounts.length !== 1 ? 's' : ''} tracked
            </p>
          </div>
        </div>

        {sortedAccounts.length === 0 ? (
          <div className="py-10 text-center flex flex-col items-center gap-3">
            <EmptyLedgerArt className="h-24 w-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">No accounts yet</p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Add your checking, savings, or cash accounts to establish your starting balance.
              </p>
            </div>
            <Button size="sm" className="mt-1" onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Account
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-black/[0.05]">
            {sortedAccounts.map(account => {
              const inBase = convertCurrency(account.balance, account.currency, baseCurrency);
              const showBaseConversion = account.currency !== baseCurrency;
              return (
                <div
                  key={account.id}
                  className={cn(
                    'group/row flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1 transition-opacity',
                    account.excludeFromProjection && 'opacity-70',
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="font-semibold text-sm sm:text-base text-foreground truncate">
                      {account.name}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/80 shrink-0">
                      {account.currency}
                    </span>
                    {account.excludeFromProjection && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-foreground/70 shrink-0">
                        <EyeOff className="h-3 w-3" /> Excluded
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0 ml-auto">
                    <div className="text-right tabular-nums">
                      <div className="text-base font-semibold text-foreground">
                        {formatCurrency(account.balance, account.currency)}
                      </div>
                      {showBaseConversion && (
                        <div className="text-[11px] text-muted-foreground">
                          ≈ {formatCurrency(inBase, baseCurrency)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => toggleExcludeAccount(account)}
                        title={account.excludeFromProjection ? 'Include in cash flow & Dashboard' : 'Exclude from cash flow & Dashboard'}
                      >
                        {account.excludeFromProjection ? (
                          <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                      </Button>
                      <Button variant="ghost" size="icon-xs" onClick={() => openEdit(account)} title="Edit account">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => { setAccountToDelete(account); setDeleteDialogOpen(true); }}
                        title="Delete account"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => {
        setDialogOpen(open);
        if (!open) {
          setForm({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
          setEditingAccount(null);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingAccount ? 'Edit Account' : 'Add Account'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="account-name">Account Name</Label>
              <Input id="account-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Main Checking" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="account-currency">Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm(f => ({ ...f, currency: v as Currency }))}>
                <SelectTrigger id="account-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="account-balance">Current Balance</Label>
              <MathInput id="account-balance" value={form.balance} onValueChange={val => setForm(f => ({ ...f, balance: val }))} placeholder="0.00 or e.g. 100+50" />
            </div>
            <div className="flex items-start space-x-2.5 pt-1">
              <Checkbox
                id="account-exclude"
                checked={form.excludeFromProjection}
                onCheckedChange={(checked) => setForm(f => ({ ...f, excludeFromProjection: checked === true }))}
              />
              <div className="grid gap-1 leading-none">
                <Label htmlFor="account-exclude" className="cursor-pointer">
                  Exclude from cash flow & projections
                </Label>
                <p className="text-xs text-muted-foreground">
                  Hidden from Dashboard and cash flow projections (e.g. investments or emergency funds).
                </p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit}>{editingAccount ? 'Save Changes' : 'Add Account'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Account</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete <strong>{accountToDelete?.name}</strong>? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reconcile Balances Dialog */}
      <Dialog open={updateAllDialogOpen} onOpenChange={setUpdateAllDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reconcile Balances</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground mb-2">
            Enter the actual current balances for your accounts. A discrepancy transaction will be recorded for visible cash flow accounts, and past paid transactions will be archived from current cash calculations to reset your baseline. Excluded accounts are updated without affecting cash flow reconciliation.
          </p>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {accounts.map(account => (
              <div key={account.id} className="grid grid-cols-[1fr_132px] items-center gap-4">
                <Label htmlFor={`update-${account.id}`} className="flex items-center gap-1.5 min-w-0" title={account.name}>
                  <span className="truncate">{account.name} ({account.currency})</span>
                  {account.excludeFromProjection && (
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground shrink-0">
                      Excluded
                    </span>
                  )}
                </Label>
                <MathInput
                  id={`update-${account.id}`}
                  value={updateAllForm[account.id] ?? ''}
                  onValueChange={val => setUpdateAllForm(f => ({ ...f, [account.id]: val }))}
                  placeholder="0.00 or e.g. 10+5"
                />
              </div>
            ))}
          </div>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setUpdateAllDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleUpdateAllSubmit}>Confirm Update</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
