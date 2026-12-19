import { useState, useEffect, useCallback } from 'react';
import { Plus, X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { evaluateMathExpression } from '@/lib/utils';
import type { Currency } from '@/lib/types';
import { SUPPORTED_CURRENCIES } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { MathInput } from '@/components/ui/MathInput';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

interface AccountsSetupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface DraftAccount {
  key: number;
  name: string;
  currency: Currency;
  balance: string;
}

let draftKey = 0;

/**
 * First-run account setup. Creates accounts with their starting balances only:
 * no adjustment transaction is added and existing transactions are not marked
 * as reconciled.
 */
export function AccountsSetupDialog({ open, onOpenChange }: AccountsSetupDialogProps) {
  const { addAccount, baseCurrency } = useData();

  const makeDraft = useCallback(
    (): DraftAccount => ({ key: ++draftKey, name: '', currency: baseCurrency, balance: '' }),
    [baseCurrency],
  );

  const [drafts, setDrafts] = useState<DraftAccount[]>([]);

  useEffect(() => {
    if (open) setDrafts([makeDraft()]);
  }, [open, makeDraft]);

  const updateDraft = (key: number, patch: Partial<DraftAccount>) =>
    setDrafts(ds => ds.map(d => (d.key === key ? { ...d, ...patch } : d)));

  const removeDraft = (key: number) => setDrafts(ds => ds.filter(d => d.key !== key));

  const handleSubmit = useCallback(() => {
    const filled = drafts.filter(d => d.name.trim() || d.balance.trim());
    if (filled.length === 0) {
      toast.error('Add at least one account');
      return;
    }

    const parsed: { name: string; currency: Currency; balance: number }[] = [];
    for (const d of filled) {
      const name = d.name.trim();
      if (!name) {
        toast.error('Give each account a name');
        return;
      }
      const balance = d.balance.trim() === '' ? 0 : evaluateMathExpression(d.balance);
      if (isNaN(balance)) {
        toast.error(`Please enter a valid amount for ${name} (e.g. 100 or 50+50)`);
        return;
      }
      parsed.push({ name, currency: d.currency, balance });
    }

    parsed.forEach(a => addAccount({ ...a, excludeFromProjection: false }));
    toast.success(parsed.length === 1 ? 'Account added' : `${parsed.length} accounts added`);
    onOpenChange(false);
  }, [drafts, addAccount, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set up your accounts</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground mb-2">
          Add each account and how much is in it right now. Your transactions stay as they are.
        </p>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto px-1.5 py-1.5 -mx-1.5 -my-1.5">
          {drafts.map((d, i) => (
            <div key={d.key} className="grid grid-cols-[1fr_88px_120px_32px] items-center gap-2">
              <Input
                aria-label={`Account ${i + 1} name`}
                value={d.name}
                onChange={e => updateDraft(d.key, { name: e.target.value })}
                placeholder={i === 0 ? 'e.g. Main account' : 'Account name'}
                autoFocus={i === drafts.length - 1}
              />
              <Select value={d.currency} onValueChange={v => updateDraft(d.key, { currency: v as Currency })}>
                <SelectTrigger aria-label={`Account ${i + 1} currency`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MathInput
                aria-label={`Account ${i + 1} balance`}
                value={d.balance}
                onValueChange={val => updateDraft(d.key, { balance: val })}
                placeholder="0.00"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={`Remove account ${i + 1}`}
                disabled={drafts.length === 1}
                onClick={() => removeDraft(d.key)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2"
            onClick={() => setDrafts(ds => [...ds, makeDraft()])}
          >
            <Plus className="h-3.5 w-3.5" /> Add another account
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSubmit}>Save accounts</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
