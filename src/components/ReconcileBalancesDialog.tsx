import { useState, useEffect, useCallback } from 'react';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { useProjection } from '@/hooks/useProjection';
import { convertCurrency } from '@/lib/currency-service';
import { evaluateMathExpression } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { MathInput } from '@/components/ui/MathInput';
import { toast } from 'sonner';

interface ReconcileBalancesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReconcileBalancesDialog({ open, onOpenChange }: ReconcileBalancesDialogProps) {
  const { accounts, updateAccount, addTransaction, reconcileAllPaid, baseCurrency } = useData();
  const { triggerBloom } = useAtmosphere();
  const projection = useProjection();

  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      const initialForm: Record<string, string> = {};
      accounts.forEach(a => {
        initialForm[a.id] = a.balance.toString();
      });
      setForm(initialForm);
    }
  }, [open, accounts]);

  const handleSubmit = useCallback(() => {
    let newActualCashBase = 0;
    const newBalances: Record<string, number> = {};

    for (const account of accounts) {
      const valStr = form[account.id];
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

    triggerBloom({ paletteOverride: 'forest', strength: 1.0 });
    toast.success('Accounts updated and cash reconciled');
    onOpenChange(false);
  }, [accounts, form, projection.currentCash, addTransaction, updateAccount, reconcileAllPaid, baseCurrency, triggerBloom, onOpenChange]);

  const activeAccounts = accounts.filter(a => !a.excludeFromProjection);
  const inactiveAccounts = accounts.filter(a => a.excludeFromProjection);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update your balances</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground mb-2">
          Type how much money is in each account right now. We&apos;ll fix any difference automatically and start fresh from today.
        </p>
        <div className="space-y-4 max-h-[60vh] overflow-y-auto px-1.5 py-1.5 -mx-1.5 -my-1.5">
          {activeAccounts.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-foreground/75">Active</h3>
              <div className="space-y-3">
                {activeAccounts.map(account => (
                  <div key={account.id} className="grid grid-cols-[1fr_132px] items-center gap-4">
                    <Label htmlFor={`reconcile-${account.id}`} className="flex items-center gap-1.5 min-w-0" title={account.name}>
                      <span className="truncate leading-normal">{account.name} ({account.currency})</span>
                    </Label>
                    <MathInput
                      id={`reconcile-${account.id}`}
                      value={form[account.id] ?? ''}
                      onValueChange={val => setForm(f => ({ ...f, [account.id]: val }))}
                      placeholder="0.00 or e.g. 10+5"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {inactiveAccounts.length > 0 && (
            <div className={activeAccounts.length > 0 ? 'space-y-2.5 pt-3 border-t border-border/50' : 'space-y-2.5'}>
              <h3 className="text-xs font-semibold text-foreground/75">
                Inactive{' '}
                <span className="font-normal text-muted-foreground">
                  (these accounts don&apos;t count toward current cash)
                </span>
              </h3>
              <div className="space-y-3">
                {inactiveAccounts.map(account => (
                  <div key={account.id} className="grid grid-cols-[1fr_132px] items-center gap-4">
                    <Label htmlFor={`reconcile-${account.id}`} className="flex items-center gap-1.5 min-w-0" title={account.name}>
                      <span className="truncate leading-normal">{account.name} ({account.currency})</span>
                    </Label>
                    <MathInput
                      id={`reconcile-${account.id}`}
                      value={form[account.id] ?? ''}
                      onValueChange={val => setForm(f => ({ ...f, [account.id]: val }))}
                      placeholder="0.00 or e.g. 10+5"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit}>Save balances</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
