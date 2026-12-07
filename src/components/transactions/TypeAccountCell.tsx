import { useState, useMemo } from 'react';
import { X, Check, Landmark } from 'lucide-react';
import type { Account, TransactionType } from '@/lib/types';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { identifyAccountForTransaction } from '@/lib/account-matcher';
import { formatInvestmentAccounts, formatTransferAccounts, getEffectiveCashflowType } from '@/lib/transfer-utils';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface TypeAccountCellProps {
  type: TransactionType;
  accountId?: string;
  toAccountId?: string;
  description?: string;
  accounts: Account[];
  onSelectAccount?: (accountId: string | undefined) => void;
  disabled?: boolean;
  isMultiSelected?: boolean;
  selectedCount?: number;
  className?: string;
}

export function TypeAccountCell({
  type,
  accountId,
  toAccountId,
  description,
  accounts,
  onSelectAccount,
  disabled = false,
  isMultiSelected = false,
  selectedCount,
  className,
}: TypeAccountCellProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Always run hooks unconditionally at top level
  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);

  const identifiedAccount = useMemo(() => {
    if (type === 'investment' || type === 'transfer') return undefined;
    return identifyAccountForTransaction({ accountId, description }, accounts);
  }, [type, accountId, description, accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(a => a.name.toLowerCase().includes(q) || a.currency.toLowerCase().includes(q));
  }, [accounts, search]);

  // 1. Investments show optional From/To route when linked to accounts, or 'Investment' when external
  if (type === 'investment') {
    const label = formatInvestmentAccounts({ accountId, toAccountId }, accountById);
    return <TypeBadge type="investment" label={label} className={className} />;
  }

  // 2. Transfers show From -> To with effective cashflow color (red/green for cross-visibility, grey for neutral)
  if (type === 'transfer') {
    const eff = getEffectiveCashflowType({ type, accountId, toAccountId }, accountById);
    const label = formatTransferAccounts({ accountId, toAccountId }, accountById);
    return <TypeBadge type={eff ?? 'transfer'} label={label} className={className} />;
  }

  const label = identifiedAccount ? identifiedAccount.name : undefined;

  const handleSelect = (acc: Account) => {
    if (onSelectAccount) {
      onSelectAccount(acc.id);
      toast.success('Account set to "' + acc.name + '"');
    }
    setOpen(false);
    setSearch('');
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onSelectAccount) {
      onSelectAccount(undefined);
      toast.success('Account link removed');
    }
    setOpen(false);
    setSearch('');
  };

  if (disabled || !onSelectAccount) {
    return <TypeBadge type={type} label={label} className={className} />;
  }

  return (
    <Popover
      open={open}
      onOpenChange={isOpen => {
        setOpen(isOpen);
        if (!isOpen) setSearch('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center rounded cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={identifiedAccount ? 'Account: ' + identifiedAccount.name + ' (Click to change)' : 'Click to assign account'}
        >
          <TypeBadge
            type={type}
            label={label}
            className={cn('cursor-pointer hover:opacity-85 transition-opacity', className)}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2" align="start">
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 py-0.5">
            <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" />
              Assign Account
            </span>
            <span className="text-[10px] text-muted-foreground uppercase">{type}</span>
          </div>

          {isMultiSelected && !!selectedCount && selectedCount > 1 && (
            <div className="px-2 py-1 bg-primary/10 rounded text-[11px] font-medium text-primary">
              Applying to {selectedCount} selected items
            </div>
          )}

          {accounts.length > 3 && (
            <Input
              placeholder="Search account..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-8 text-xs"
              autoFocus
            />
          )}

          {(accountId || identifiedAccount) && (
            <button
              type="button"
              onClick={handleRemove}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 rounded cursor-pointer transition-colors font-medium text-left"
            >
              <X className="h-3.5 w-3.5" />
              Remove account link
            </button>
          )}

          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {filteredAccounts.map(acc => {
              const isSelected = accountId === acc.id || identifiedAccount?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleSelect(acc)}
                  className={'w-full flex items-center justify-between px-2 py-1.5 text-xs rounded cursor-pointer transition-colors text-left ' + (
                    isSelected
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'hover:bg-muted text-foreground'
                  )}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Landmark className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="truncate">{acc.name}</span>
                    <span className="text-[10px] text-muted-foreground/80 shrink-0">({acc.currency})</span>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-1" />}
                </button>
              );
            })}

            {filteredAccounts.length === 0 && (
              <p className="text-xs text-muted-foreground p-2 text-center">
                {accounts.length === 0 ? 'No accounts configured' : 'No matching accounts'}
              </p>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
