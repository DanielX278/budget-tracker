import { useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, EyeOff, Eye } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import type { Account, Currency } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardAction } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { evaluateMathExpression } from '@/lib/utils';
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
    // Calculate new total actual cash in baseCurrency (visible accounts only)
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

    // 1. Record discrepancy if non-zero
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

    // 2. Update all accounts
    accounts.forEach(account => {
      const newVal = newBalances[account.id];
      if (newVal !== account.balance) {
        updateAccount({ ...account, balance: newVal });
      }
    });

    // 3. Mark past paid items as reconciled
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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Accounts</h1>
          <p className="text-muted-foreground">Manage your bank accounts and balances</p>
        </div>
        {accounts.length > 0 && (
          <Button variant="outline" onClick={openUpdateAll}>
            <RefreshCw className="h-4 w-4 mr-2" /> Reconcile Balances
          </Button>
        )}
      </div>

      <AccountsBreakdown />

      <Card>
        <CardHeader>
          <CardTitle>All Accounts</CardTitle>
          <CardDescription>{accounts.length} account{accounts.length !== 1 ? 's' : ''} total</CardDescription>
          <CardAction>
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4 mr-2" /> Add Account
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account Name</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedAccounts.map(account => (
                <TableRow key={account.id} className={account.excludeFromProjection ? 'opacity-75' : ''}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{account.name}</span>
                      {account.excludeFromProjection && (
                        <Badge variant="secondary" className="text-[11px] font-normal gap-1 px-1.5 py-0">
                          <EyeOff className="h-3 w-3" /> Excluded
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{account.currency}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{formatCurrency(account.balance, account.currency)}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => toggleExcludeAccount(account)}
                      title={account.excludeFromProjection ? 'Include in cash flow & Dashboard' : 'Exclude from cash flow & Dashboard'}
                    >
                      {account.excludeFromProjection ? <Eye className="h-4 w-4 text-muted-foreground" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(account)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => { setAccountToDelete(account); setDeleteDialogOpen(true); }}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {accounts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    No accounts yet. Click "Add Account" to create one.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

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
            <div>
              <Label htmlFor="account-name">Account Name</Label>
              <Input id="account-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Main Checking" />
            </div>
            <div>
              <Label htmlFor="account-currency">Currency</Label>
              <Select value={form.currency} onValueChange={(v) => setForm(f => ({ ...f, currency: v as Currency }))}>
                <SelectTrigger id="account-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="account-balance">Current Balance</Label>
              <MathInput id="account-balance" value={form.balance} onValueChange={val => setForm(f => ({ ...f, balance: val }))} placeholder="0.00 or e.g. 100+50" />
            </div>
            <div className="flex items-start space-x-2 pt-1">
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
          <p className="text-muted-foreground">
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
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
            {accounts.map(account => (
              <div key={account.id} className="grid grid-cols-[1fr_120px] items-center gap-4">
                <Label htmlFor={`update-${account.id}`} className="flex items-center gap-1.5 min-w-0" title={account.name}>
                  <span className="truncate">{account.name} ({account.currency})</span>
                  {account.excludeFromProjection && (
                    <Badge variant="secondary" className="text-[10px] font-normal px-1.5 py-0 shrink-0">
                      Excluded
                    </Badge>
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
