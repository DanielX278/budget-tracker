import { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  COMMON_CURRENCIES,
  CURRENCY_NAMES,
  SUPPORTED_CURRENCIES,
  type Currency,
} from '@/lib/types';
import { cn, evaluateMathExpression, isMathOperation, normalizeMathExpression } from '@/lib/utils';

const OTHER_CURRENCIES = SUPPORTED_CURRENCIES.filter(
  (c) => !COMMON_CURRENCIES.includes(c),
);

interface CurrencyAmountInputProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  currency: Currency;
  onCurrencyChange: (currency: Currency) => void;
  onFormulaChange?: (formula: string | undefined) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}

export function CurrencyAmountInput({
  id,
  value,
  onValueChange,
  currency,
  onCurrencyChange,
  onFormulaChange,
  placeholder = '0.00 or 10+5',
  className,
  inputClassName,
  disabled,
  ariaLabel,
  onKeyDown,
}: CurrencyAmountInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setCurrencyOpen(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setCurrencyOpen(false);
      closeTimerRef.current = null;
    }, 120);
  };

  const handleEvaluate = () => {
    if (!localValue.trim()) return;
    const result = evaluateMathExpression(localValue);
    if (!isNaN(result)) {
      if (isMathOperation(localValue)) {
        onFormulaChange?.(normalizeMathExpression(localValue));
      }
      const formatted = result.toFixed(2);
      if (formatted !== localValue) {
        setLocalValue(formatted);
        onValueChange(formatted);
      }
    }
  };

  const handleSelect = (next: Currency) => {
    onCurrencyChange(next);
    setCurrencyOpen(false);
  };

  return (
    <div
      className={cn(
        'flex h-10 w-full min-w-0 items-center gap-1.5 rounded-xl border border-transparent bg-muted/85 pl-3.5 pr-1.5 transition-[color,background-color,border-color,box-shadow] duration-150',
        'hover:bg-accent/70 focus-within:border-border focus-within:bg-white focus-within:ring-[3px] focus-within:ring-ring/25',
        disabled && 'pointer-events-none opacity-50',
        className,
      )}
    >
      <div className="relative inline-grid min-w-0 flex-1 items-center overflow-hidden">
        <span
          aria-hidden="true"
          className={cn(
            'invisible col-start-1 row-start-1 whitespace-pre text-base md:text-sm font-medium tabular-nums pr-0.5',
            inputClassName,
          )}
        >
          {localValue || placeholder}
        </span>
        <input
          id={id}
          type="text"
          size={1}
          inputMode="decimal"
          disabled={disabled}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={localValue}
          onChange={(e) => {
            const next = e.target.value;
            setLocalValue(next);
            onValueChange(next);
            if (onFormulaChange) {
              onFormulaChange(isMathOperation(next) ? normalizeMathExpression(next) : undefined);
            }
          }}
          onBlur={handleEvaluate}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleEvaluate();
            onKeyDown?.(e);
          }}
          className={cn(
            'col-start-1 row-start-1 w-full min-w-0 bg-transparent text-right text-base md:text-sm font-medium tabular-nums text-foreground placeholder:text-muted-foreground outline-none',
            inputClassName,
          )}
        />
      </div>

      <Popover open={currencyOpen} onOpenChange={setCurrencyOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            onMouseEnter={openMenu}
            onMouseLeave={scheduleClose}
            aria-label={`Currency: ${currency}. Click or hover to change`}
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#ECEAE3] px-2 py-1 font-mono text-xs font-semibold leading-none text-foreground/85 transition-colors cursor-pointer select-none outline-none',
              'hover:bg-[#E1DED6] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            {currency}
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={6}
          onMouseEnter={openMenu}
          onMouseLeave={scheduleClose}
          className="w-52 max-h-64 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.18)] ring-1 ring-black/[0.06] border-0"
        >
          {COMMON_CURRENCIES.map((c) => {
            const selected = c === currency;
            return (
              <button
                key={c}
                type="button"
                onClick={() => handleSelect(c)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                  selected
                    ? 'bg-[#F4F3EF] text-foreground'
                    : 'text-foreground/80 hover:bg-[#F4F3EF]/75 hover:text-foreground',
                )}
              >
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono text-xs font-semibold shrink-0">{c}</span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {CURRENCY_NAMES[c]}
                  </span>
                </span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />}
              </button>
            );
          })}

          <div className="my-1 h-px bg-black/[0.06]" />

          {OTHER_CURRENCIES.map((c) => {
            const selected = c === currency;
            return (
              <button
                key={c}
                type="button"
                onClick={() => handleSelect(c)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                  selected
                    ? 'bg-[#F4F3EF] text-foreground'
                    : 'text-foreground/80 hover:bg-[#F4F3EF]/75 hover:text-foreground',
                )}
              >
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono text-xs font-semibold shrink-0">{c}</span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {CURRENCY_NAMES[c]}
                  </span>
                </span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />}
              </button>
            );
          })}
        </PopoverContent>
      </Popover>
    </div>
  );
}
