import { useState, useMemo } from 'react';
import { X, Check, Landmark, ArrowLeftRight, TrendingUp } from 'lucide-react';
import type { Account, TransactionType } from '@/lib/types';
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
  needsAttention?: boolean;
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
  needsAttention = false,
  className,
}: TypeAccountCellProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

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

  if (type === 'investment') {
    const label = formatInvestmentAccounts({ accountId, toAccountId }, accountById);
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 max-w-[160px]',
          className,
        )}
        title={label}
      >
        <TrendingUp className="h-3 w-3 shrink-0 text-amber-700" />
        <span className="truncate">{label}</span>
      </span>
    );
  }

  if (type === 'transfer') {
    const eff = getEffectiveCashflowType({ type, accountId, toAccountId }, accountById);
    const label = formatTransferAccounts({ accountId, toAccountId }, accountById);
    const toneClass =
      eff === 'revenue'
        ? 'bg-emerald-50 text-emerald-800'
        : eff === 'expense'
          ? 'bg-rose-50 text-rose-800'
          : 'bg-white/80 text-muted-foreground';
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium max-w-[160px]',
          toneClass,
          className,
        )}
        title={label}
      >
        <ArrowLeftRight className="h-3 w-3 shrink-0 opacity-75" />
        <span className="truncate">{label}</span>
      </span>
    );
  }

  const label = identifiedAccount?.name;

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

  const quietLabel = (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full text-xs transition-colors max-w-[140px]',
        needsAttention && !label
          ? 'text-amber-800 font-medium px-1.5 py-0.5 hover:bg-amber-100/60'
          : label
            ? 'text-muted-foreground hover:text-foreground px-2 py-0.5 hover:bg-white/90'
            : 'text-muted-foreground/75 hover:text-foreground px-2 py-0.5 hover:bg-white/90',
        className,
      )}
    >
      {!(needsAttention && !label) && (
        <span
          aria-hidden="true"
          className={cn(
            'h-1.5 w-1.5 rounded-full shrink-0',
            type === 'revenue' ? 'bg-emerald-600' : 'bg-foreground/30',
          )}
        />
      )}
      <span className="truncate">
        {label ?? (needsAttention ? '+ Account' : type === 'revenue' ? 'Income' : 'Account')}
      </span>
    </span>
  );

  if (disabled || !onSelectAccount) {
    return quietLabel;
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
          className="inline-flex items-center rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={identifiedAccount ? `Account: ${identifiedAccount.name} (click to change)` : 'Click to assign account'}
        >
          {quietLabel}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2" align="end">
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" />
              Assign Account
            </span>
            <span className="text-[11px] text-muted-foreground capitalize">{type}</span>
          </div>

          {isMultiSelected && !!selectedCount && selectedCount > 1 && (
            <div className="px-2 py-1 bg-sky-50 rounded-lg text-[11px] font-medium text-sky-800">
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
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors font-medium text-left"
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
                  className={cn(
                    'w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-lg cursor-pointer transition-colors text-left',
                    isSelected
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'hover:bg-muted text-foreground',
                  )}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Landmark className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="truncate">{acc.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">{acc.currency}</span>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 text-foreground shrink-0 ml-1" />}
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
