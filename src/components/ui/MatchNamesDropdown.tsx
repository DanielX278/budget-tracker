import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface MatchNamesDropdownProps {
  aliases: string[];
  onAliasesChange: (aliases: string[]) => void;
  variableAmount: boolean;
  onVariableAmountChange: (checked: boolean) => void;
  pendingAlias?: string;
  onPendingAliasChange?: (value: string) => void;
  defaultOpen?: boolean;
  idPrefix?: string;
}

export function MatchNamesDropdown({
  aliases,
  onAliasesChange,
  variableAmount,
  onVariableAmountChange,
  pendingAlias: controlledPending,
  onPendingAliasChange,
  defaultOpen = false,
  idPrefix = 'match-names',
}: MatchNamesDropdownProps) {
  const [open, setOpen] = useState(defaultOpen || aliases.length > 0 || variableAmount);
  const [internalPending, setInternalPending] = useState('');

  const inputValue = controlledPending !== undefined ? controlledPending : internalPending;
  const setInputValue = (val: string) => {
    if (onPendingAliasChange) {
      onPendingAliasChange(val);
    } else {
      setInternalPending(val);
    }
  };

  const addAlias = () => {
    const clean = inputValue.trim();
    if (clean && !aliases.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      onAliasesChange([...aliases, clean]);
    }
    setInputValue('');
  };

  const activeCount = aliases.length;

  return (
    <div className="rounded-2xl bg-[#F4F3EF] transition-colors">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer rounded-2xl hover:bg-[#ECEAE4]/70 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-medium text-foreground truncate">
            Match other names
          </span>
          {activeCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
              {activeCount}
            </span>
          )}
          {variableAmount && (
            <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-foreground/75">
              Any amount
            </span>
          )}
        </div>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="space-y-3 px-3.5 pb-3.5 pt-0.5">
          <p className="text-xs text-muted-foreground leading-relaxed">
            If your bank or receipt uses a different name, add it here to link it automatically.
          </p>

          {aliases.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {aliases.map((alias) => (
                <Badge key={alias} variant="secondary" className="gap-1 bg-white text-xs text-foreground">
                  {alias}
                  <button
                    type="button"
                    onClick={() => onAliasesChange(aliases.filter((a) => a !== alias))}
                    className="hover:text-destructive cursor-pointer"
                    aria-label={`Remove name ${alias}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addAlias();
                }
              }}
              placeholder="e.g. SBB CFF FFS"
              className="h-9 bg-white text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 shrink-0 bg-white"
              onClick={addAlias}
            >
              Add
            </Button>
          </div>

          <label
            htmlFor={`${idPrefix}-var-amt`}
            className="flex items-start gap-2.5 pt-0.5 cursor-pointer select-none"
          >
            <Checkbox
              id={`${idPrefix}-var-amt`}
              checked={variableAmount}
              onCheckedChange={(c) => onVariableAmountChange(Boolean(c))}
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-medium text-foreground">Allow any amount</span>
              <span className="block text-[11px] text-muted-foreground">
                Match even when the price changes
              </span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
