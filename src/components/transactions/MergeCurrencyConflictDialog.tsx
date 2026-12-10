import { useState } from 'react';
import { AlertTriangle, Check, GitMerge } from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import type { Currency } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface MergeCurrencyConflictDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incomingLabel: string;
  incomingDescription: string;
  incomingAmount: number;
  incomingCurrency: Currency;
  matchedLabel: string;
  matchedDescription: string;
  matchedAmount: number;
  matchedCurrency: Currency;
  onConfirm: (choice: 'incoming' | 'matched') => void;
}

export function MergeCurrencyConflictDialog(props: MergeCurrencyConflictDialogProps) {
  if (!props.open) return null;
  return (
    <MergeCurrencyConflictDialogInner
      key={`${props.incomingCurrency}-${props.incomingAmount}-${props.matchedCurrency}-${props.matchedAmount}`}
      {...props}
    />
  );
}

function MergeCurrencyConflictDialogInner({
  open,
  onOpenChange,
  incomingLabel,
  incomingDescription,
  incomingAmount,
  incomingCurrency,
  matchedLabel,
  matchedDescription,
  matchedAmount,
  matchedCurrency,
  onConfirm,
}: MergeCurrencyConflictDialogProps) {
  const [choice, setChoice] = useState<'incoming' | 'matched' | null>(null);

  const handleConfirm = () => {
    if (!choice) return;
    onConfirm(choice);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            Currency Conflict
          </DialogTitle>
          <DialogDescription>
            These two entries have different currencies (<strong>{incomingCurrency}</strong> vs{' '}
            <strong>{matchedCurrency}</strong>). Choose which currency and value to keep after merging.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 py-2">
          <button
            type="button"
            onClick={() => setChoice('incoming')}
            className={cn(
              'min-w-0 text-left rounded-md border p-3 transition-colors space-y-1 cursor-pointer',
              choice === 'incoming'
                ? 'border-primary bg-primary/10 ring-1 ring-primary'
                : 'hover:bg-muted/50',
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {incomingLabel}
              </span>
              {choice === 'incoming' && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
            </div>
            <div className="text-base font-semibold">
              {formatCurrency(incomingAmount, incomingCurrency)}
            </div>
            <div className="text-xs text-muted-foreground truncate" title={incomingDescription}>
              {incomingDescription}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setChoice('matched')}
            className={cn(
              'min-w-0 text-left rounded-md border p-3 transition-colors space-y-1 cursor-pointer',
              choice === 'matched'
                ? 'border-primary bg-primary/10 ring-1 ring-primary'
                : 'hover:bg-muted/50',
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {matchedLabel}
              </span>
              {choice === 'matched' && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
            </div>
            <div className="text-base font-semibold">
              {formatCurrency(matchedAmount, matchedCurrency)}
            </div>
            <div className="text-xs text-muted-foreground truncate" title={matchedDescription}>
              {matchedDescription}
            </div>
          </button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={!choice} className="gap-1.5">
            <GitMerge className="h-4 w-4" /> Merge &amp; Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
