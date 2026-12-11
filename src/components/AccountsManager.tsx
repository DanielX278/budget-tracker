import { useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, RefreshCw, EyeOff, Eye } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { FluxKnot } from '@/components/flux/FluxKnot';
import { buildCurrencyOrbitShape } from '@/components/flux/fluxShapes';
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
import { ReconcileBalancesDialog } from './ReconcileBalancesDialog';

export function AccountsManager() {
  const { accounts, addAccount, updateAccount, deleteAccount, baseCurrency, ratesVersion } = useData();

  // Sort accounts highest base-currency balance first (matching AccountsBreakdown above)
  const sortedAccounts = useMemo(() => {
    void ratesVersion;
    return [...accounts].sort(
      (a, b) =>
        convertCurrency(b.balance, b.currency, baseCurrency) -
        convertCurrency(a.balance, a.currency, baseCurrency),
    );
  }, [accounts, baseCurrency, ratesVersion]);

  const { totalLiquidityBase, includedLiquidityBase, excludedLiquidityBase, currencyShares } = useMemo(() => {
    void ratesVersion;
    let total = 0;
    let included = 0;
    let excluded = 0;
    const byCur = new Map<string, number>();

    for (const acc of accounts) {
      const inBase = convertCurrency(acc.balance, acc.currency, baseCurrency);
      total += inBase;
      if (acc.excludeFromProjection) {
        excluded += inBase;
      } else {
        included += inBase;
      }
      const positive = Math.max(0, inBase);
      byCur.set(acc.currency, (byCur.get(acc.currency) ?? 0) + positive);
    }

    const positiveSum = Array.from(byCur.values()).reduce((s, v) => s + v, 0);
    const shares = Array.from(byCur.entries())
      .map(([currency, amount]) => ({
        currency,
        share: positiveSum > 0 ? amount / positiveSum : (byCur.size > 0 ? 1 / byCur.size : 1),
      }))
      .sort((a, b) => b.share - a.share);

    return {
      totalLiquidityBase: total,
      includedLiquidityBase: included,
      excludedLiquidityBase: excluded,
      currencyShares: shares,
    };
  }, [accounts, baseCurrency, ratesVersion]);

  const orbitShape = useMemo(
    () => buildCurrencyOrbitShape(baseCurrency, currencyShares),
    [baseCurrency, currencyShares],
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null);

  const [updateAllDialogOpen, setUpdateAllDialogOpen] = useState(false);

  const openUpdateAll = useCallback(() => {
    setUpdateAllDialogOpen(true);
  }, []);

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
      {/* Asymmetric Open Porcelain Top Stage */}
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="space-y-2">
            <h1 className="text-3xl sm:text-[40px] font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
              Accounts
            </h1>
            <div className="pt-1 space-y-1">
              <div className="text-3xl sm:text-[44px] font-bold tracking-[-0.034em] leading-[1.04] text-foreground tabular-nums">
                {formatCurrency(totalLiquidityBase, baseCurrency)}
              </div>
              <p className="text-sm text-muted-foreground tabular-nums">
                Consolidated net liquidity across {accounts.length} account{accounts.length === 1 ? '' : 's'}
                {currencyShares.length > 1 ? ` · ${currencyShares.length} currencies` : ''}
                {Math.abs(excludedLiquidityBase) > 0.005
                  ? ` (${formatCurrency(includedLiquidityBase, baseCurrency)} in cash flow · ${formatCurrency(excludedLiquidityBase, baseCurrency)} excluded)`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Account
            </Button>
            {accounts.length > 0 && (
              <Button variant="secondary" size="sm" onClick={openUpdateAll}>
                <RefreshCw className="h-4 w-4" /> Reconcile Balances
              </Button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 xl:col-span-4 flex items-center justify-center lg:justify-end">
          <FluxKnot
            shape={orbitShape}
            palette="ocean"
            energy="calm"
            interactive
            className="h-[144px] sm:h-[168px] lg:h-[184px] w-full max-w-[360px]"
            ariaLabel={`Currency orbits centered on ${baseCurrency}`}
          />
        </div>
      </header>

      <AccountsBreakdown />

      {/* Editorial Accounts Tonal Sheet */}
      <section className="rounded-[32px] bg-[#F4F3EF] p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
              All accounts
            </h2>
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
          <div className="space-y-1.5">
            {sortedAccounts.map(account => {
              const inBase = convertCurrency(account.balance, account.currency, baseCurrency);
              const showBaseConversion = account.currency !== baseCurrency;
              return (
                <div
                  key={account.id}
                  className={cn(
                    'group/row flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl bg-white/80 hover:bg-white px-4 py-3.5 transition-colors duration-150',
                    account.excludeFromProjection && 'opacity-75',
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="font-semibold text-[15px] text-foreground truncate">
                      {account.name}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[#F4F3EF] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/85 shrink-0">
                      {account.currency}
                    </span>
                    {account.excludeFromProjection && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECEAE4] px-2.5 py-0.5 text-[11px] font-medium text-foreground/75 shrink-0">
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
                        <div className="text-xs text-muted-foreground">
                          ≈ {formatCurrency(inBase, baseCurrency)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-150">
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
                        className="text-rose-700 hover:bg-[#FFEBEF] hover:text-rose-800"
                        onClick={() => { setAccountToDelete(account); setDeleteDialogOpen(true); }}
                        title="Delete account"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
      <ReconcileBalancesDialog
        open={updateAllDialogOpen}
        onOpenChange={setUpdateAllDialogOpen}
      />
    </div>
  );
}
