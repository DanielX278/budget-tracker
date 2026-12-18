import { useState, useRef, useEffect } from 'react';
import { Check, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { evaluateMathExpression, cn } from '@/lib/utils';
import {
  COMMON_CURRENCIES,
  CURRENCY_NAMES,
  SUPPORTED_CURRENCIES,
  type Currency,
} from '@/lib/types';

const OTHER_CURRENCIES = SUPPORTED_CURRENCIES.filter(
  (c) => !COMMON_CURRENCIES.includes(c),
);

interface InlineQuickAddProps {
  placeholder: string;
  currency: Currency;
  onCurrencyChange?: (currency: Currency) => void;
  accent?: 'sky' | 'stone' | 'rose' | 'dashed';
  compact?: boolean;
  onQuickAdd: (description: string, amount: number, currency: Currency, type?: 'expense' | 'revenue') => void;
  onOpenFullDialog?: (prefill: { description: string; amount: string; currency: Currency }) => void;
}

export function InlineQuickAdd({
  placeholder,
  currency,
  onCurrencyChange,
  accent = 'stone',
  compact = false,
  onQuickAdd,
  onOpenFullDialog,
}: InlineQuickAddProps) {
  const [description, setDescription] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const descInputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openCurrencyMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setCurrencyOpen(true);
  };

  const scheduleCloseCurrencyMenu = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setCurrencyOpen(false);
      closeTimerRef.current = null;
    }, 120);
  };

  const handleSelectCurrency = (next: Currency) => {
    onCurrencyChange?.(next);
    setCurrencyOpen(false);
  };

  const trimmedDesc = description.trim();
  const trimmedAmt = amountRaw.trim();
  const isRevenueInput = trimmedDesc.startsWith('+') || trimmedAmt.startsWith('+');
  const cleanDescription = trimmedDesc.replace(/^\+\s*/, '');
  const parsedAmount = evaluateMathExpression(trimmedAmt.replace(/^\+\s*/, ''));
  const canSubmit = cleanDescription.length > 0 && !isNaN(parsedAmount) && parsedAmount > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onQuickAdd(
      cleanDescription,
      Math.round(parsedAmount * 100) / 100,
      currency,
      isRevenueInput ? 'revenue' : undefined,
    );
    setDescription('');
    setAmountRaw('');
    descInputRef.current?.focus();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'flex items-center gap-1.5 rounded-2xl transition-colors',
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2',
        accent === 'sky'
          ? 'bg-white/90 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-600/20'
          : accent === 'rose'
            ? 'bg-white/90 focus-within:bg-white focus-within:ring-2 focus-within:ring-rose-600/20'
            : accent === 'dashed'
              ? 'bg-card/85 focus-within:bg-white focus-within:ring-2 focus-within:ring-foreground/15'
              : 'bg-white/85 focus-within:bg-white focus-within:ring-2 focus-within:ring-foreground/15',
      )}
    >
      <input
        ref={descInputRef}
        type="text"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(
          'min-w-0 flex-1 bg-transparent outline-none placeholder:text-foreground/65 text-foreground',
          compact ? 'text-[13.5px]' : 'text-sm',
        )}
      />

      <div
        className={cn(
          'flex items-baseline gap-1.5 shrink-0 rounded-lg px-2.5 py-1 transition-colors',
          isRevenueInput
            ? 'bg-emerald-100/80 hover:bg-emerald-100 focus-within:bg-emerald-100 focus-within:ring-1 focus-within:ring-emerald-700/25'
            : accent === 'sky'
              ? 'bg-sky-100/80 hover:bg-sky-100 focus-within:bg-sky-100 focus-within:ring-1 focus-within:ring-sky-700/25'
              : accent === 'rose'
                ? 'bg-rose-100/75 hover:bg-rose-100 focus-within:bg-rose-100 focus-within:ring-1 focus-within:ring-rose-700/25'
                : 'bg-[#ECEAE3] hover:bg-[#E4E1D9] focus-within:bg-[#E4E1D9] focus-within:ring-1 focus-within:ring-foreground/20',
        )}
      >
        <input
          type="text"
          inputMode="decimal"
          value={amountRaw}
          onChange={(e) => setAmountRaw(e.target.value)}
          placeholder="0"
          aria-label="Amount"
          className={cn(
            'w-16 sm:w-20 bg-transparent text-right font-semibold leading-none tabular-nums outline-none placeholder:text-foreground/60 text-foreground',
            compact ? 'text-[13px]' : 'text-[14px]',
          )}
        />

        <div
          className="relative"
          onMouseEnter={openCurrencyMenu}
          onMouseLeave={scheduleCloseCurrencyMenu}
        >
          <button
            type="button"
            onClick={() => setCurrencyOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={currencyOpen}
            aria-label={`Currency: ${currency}. Hover or click to change`}
            title="Hover or click to change currency"
            className={cn(
              'font-mono text-xs leading-none font-semibold rounded px-1 py-0.5 -mr-1 transition-colors cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring',
              accent === 'sky'
                ? 'text-sky-900/85 hover:text-sky-950 hover:bg-sky-200/60'
                : accent === 'rose'
                  ? 'text-rose-900/85 hover:text-rose-950 hover:bg-rose-200/60'
                  : 'text-foreground/80 hover:text-foreground hover:bg-black/[0.06]',
            )}
          >
            {currency}
          </button>

          {currencyOpen && (
            <div className="absolute right-0 top-full pt-1.5 z-50">
              <div
                role="listbox"
                aria-label="Select currency"
                className="w-48 max-h-60 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.18)] ring-1 ring-black/[0.06]"
              >
                {COMMON_CURRENCIES.map((c) => {
                  const selected = c === currency;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelectCurrency(c)}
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
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelectCurrency(c)}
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
              </div>
            </div>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        aria-label="Add item"
        title="Add (Enter)"
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed',
          compact ? 'h-6 w-6' : 'h-7 w-7',
          canSubmit
            ? isRevenueInput
              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
              : accent === 'sky'
                ? 'bg-sky-700 text-white hover:bg-sky-800'
                : accent === 'rose'
                  ? 'bg-rose-700 text-white hover:bg-rose-800'
                  : 'bg-primary text-primary-foreground hover:bg-primary/90'
            : accent === 'sky'
              ? 'bg-sky-100/90 text-sky-900/80'
              : accent === 'rose'
                ? 'bg-rose-100/85 text-rose-900/80'
                : 'bg-[#ECEAE3] text-foreground/80',
        )}
      >
        <ChevronRight className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </button>

      {onOpenFullDialog && (
        <button
          type="button"
          onClick={() =>
            onOpenFullDialog({
              description: description.trim(),
              amount: amountRaw.trim(),
              currency,
            })
          }
          aria-label="More options"
          title="More options (currency, date, category, type)"
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-full text-foreground/65 hover:bg-black/[0.06] hover:text-foreground transition-colors cursor-pointer',
            compact ? 'h-6 w-6' : 'h-7 w-7',
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      )}
    </form>
  );
}
