import * as React from 'react';
import { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/* ────────────────────────────────────────────────────────────────────────────
 * Shared date picker system.
 *
 * Visual reference: the projection-horizon popover (CashSummary) and the
 * project Info date range (ProjectDateRange). Every date selection in the app
 * should go through these primitives instead of a native <input type="date">.
 *
 *  - DateCalendar      → the calendar panel itself (no popover)
 *  - DatePickerContent → the shared rounded-3xl popover surface
 *  - DatePopover       → wraps any custom trigger (pills, row actions, inline text)
 *  - DatePicker        → form-field trigger, drop-in for <Input type="date">
 * ──────────────────────────────────────────────────────────────────────────── */

import {
  WEEKDAY_SHORT,
  MONTH_NAMES,
  MONTH_ABBR,
  parseIsoParts,
  toIsoDate,
  getTodayIso,
  formatNaturalDate,
  formatShortNaturalDate,
} from '@/lib/date-picker-utils';

/* ── Calendar panel ───────────────────────────────────────────────────────── */

export interface DateQuickPick {
  label: string;
  value: string;
}

export interface DateCalendarProps {
  value?: string | null;
  onSelect: (iso: string) => void;
  /** Called by the footer "Clear" action. When omitted, Clear is hidden. */
  onClear?: () => void;
  clearLabel?: string;
  rangeStart?: string | null;
  rangeEnd?: string | null;
  minDate?: string | null;
  maxDate?: string | null;
  /** Month to show when there is no value. */
  defaultMonth?: string | null;
  /** Small caption shown above the calendar. */
  title?: React.ReactNode;
  /** Arbitrary content above the month navigation (e.g. preset pills). */
  header?: React.ReactNode;
  /** Footer chips. Defaults to a single "Today" chip. Pass [] to hide. */
  quickPicks?: DateQuickPick[];
}

const navButtonClass =
  'inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring';

const chipClass =
  'rounded-full bg-[#F4F3EF] hover:bg-accent px-2.5 py-1 text-xs font-semibold text-foreground/80 hover:text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:cursor-not-allowed';

export function DateCalendar({
  value,
  onSelect,
  onClear,
  clearLabel = 'Clear',
  rangeStart,
  rangeEnd,
  minDate,
  maxDate,
  defaultMonth,
  title,
  header,
  quickPicks,
}: DateCalendarProps) {
  const todayIso = useMemo(() => getTodayIso(), []);

  const initial = useMemo(() => {
    const p = parseIsoParts(value) ?? parseIsoParts(defaultMonth) ?? parseIsoParts(minDate);
    if (p) return { year: p.year, monthIndex: p.month - 1 };
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
    // Only computed on mount: the panel is remounted each time a popover opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.monthIndex);
  const [mode, setMode] = useState<'days' | 'months'>('days');

  const isOutOfBounds = (iso: string) =>
    Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate));

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const leading = (first.getDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const out: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < leading; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d });
    return out;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const picks = quickPicks ?? [{ label: 'Today', value: todayIso }];
  const showFooter = picks.length > 0 || (onClear && value);

  return (
    <div className="select-none">
      {title && (
        <div className="mb-2.5 px-0.5 text-xs font-medium text-muted-foreground">{title}</div>
      )}
      {header}

      {/* Month navigation */}
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={() => (mode === 'days' ? shiftMonth(-1) : setViewYear((y) => y - 1))}
          aria-label={mode === 'days' ? 'Previous month' : 'Previous year'}
          className={navButtonClass}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
          aria-label={mode === 'days' ? 'Choose month and year' : 'Back to days'}
          className="rounded-full px-2.5 py-1 text-xs font-semibold text-foreground tabular-nums hover:bg-accent transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {mode === 'days' ? `${MONTH_NAMES[viewMonth]} ${viewYear}` : viewYear}
        </button>
        <button
          type="button"
          onClick={() => (mode === 'days' ? shiftMonth(1) : setViewYear((y) => y + 1))}
          aria-label={mode === 'days' ? 'Next month' : 'Next year'}
          className={navButtonClass}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {mode === 'months' ? (
        <div className="grid grid-cols-3 gap-1">
          {MONTH_ABBR.map((label, idx) => {
            const isCurrent = idx === viewMonth;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setViewMonth(idx);
                  setMode('days');
                }}
                className={cn(
                  'h-9 rounded-full text-xs font-medium transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-foreground hover:bg-accent',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {WEEKDAY_SHORT.map((wd) => (
              <div key={wd} className="text-center text-xs font-medium text-muted-foreground py-0.5">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell, idx) => {
              if (!cell) return <div key={`blank-${idx}`} className="h-8" />;
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;
              const isDisabled = isOutOfBounds(cell.iso);
              const isInRange = Boolean(
                rangeStart && rangeEnd && cell.iso >= rangeStart && cell.iso <= rangeEnd && !isSelected,
              );
              const isRangeEndpoint = cell.iso === rangeStart || cell.iso === rangeEnd;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isDisabled}
                  aria-pressed={isSelected}
                  aria-label={formatNaturalDate(cell.iso)}
                  onClick={() => onSelect(cell.iso)}
                  className={cn(
                    'h-8 w-full rounded-full text-xs tabular-nums transition-colors flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isDisabled ? 'text-muted-foreground/30 cursor-not-allowed' : 'cursor-pointer',
                    isSelected
                      ? 'bg-primary text-primary-foreground font-semibold hover:bg-primary/90'
                      : isInRange
                        ? 'bg-sky-100/80 text-sky-900 hover:bg-sky-100'
                        : !isDisabled && 'hover:bg-accent text-foreground',
                    isRangeEndpoint && !isSelected && 'ring-1 ring-primary/30 font-medium',
                    isToday && !isSelected && 'font-semibold underline decoration-primary/70 underline-offset-2',
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </>
      )}

      {showFooter && (
        <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-border/50">
          <div className="flex flex-wrap items-center gap-1">
            {picks.map((pick) => (
              <button
                key={pick.label}
                type="button"
                disabled={isOutOfBounds(pick.value)}
                onClick={() => onSelect(pick.value)}
                className={chipClass}
              >
                {pick.label}
              </button>
            ))}
          </div>
          {onClear && value && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full px-1"
            >
              <X className="h-3 w-3" /> {clearLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Popover surface ──────────────────────────────────────────────────────── */

export function DatePickerContent({
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof PopoverContent>) {
  return (
    <PopoverContent
      sideOffset={8}
      className={cn(
        'w-[280px] rounded-3xl border-0 bg-white p-3.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.16)] ring-1 ring-black/[0.06]',
        className,
      )}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      {...props}
    />
  );
}

/* ── Popover with a custom trigger ────────────────────────────────────────── */

export interface DatePopoverProps extends Omit<DateCalendarProps, 'onSelect' | 'onClear'> {
  /** Called with the chosen ISO date, or '' when cleared. */
  onChange: (iso: string) => void;
  /** Show the footer Clear action when a value is set. */
  clearable?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  contentClassName?: string;
  /** Trigger element (rendered via asChild). */
  children: React.ReactElement;
}

export function DatePopover({
  onChange,
  clearable = false,
  open: controlledOpen,
  onOpenChange,
  align = 'start',
  contentClassName,
  children,
  ...calendarProps
}: DatePopoverProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <DatePickerContent align={align} className={contentClassName}>
        <DateCalendar
          {...calendarProps}
          onSelect={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
          onClear={
            clearable
              ? () => {
                  onChange('');
                  setOpen(false);
                }
              : undefined
          }
        />
      </DatePickerContent>
    </Popover>
  );
}

/* ── Form field (drop-in for <Input type="date">) ─────────────────────────── */

export interface DatePickerProps extends Omit<DatePopoverProps, 'children' | 'value'> {
  value?: string | null;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'default' | 'sm';
  className?: string;
  'aria-label'?: string;
}

export function DatePicker({
  value,
  id,
  placeholder = 'Pick a date',
  disabled,
  size = 'default',
  className,
  'aria-label': ariaLabel,
  ...popoverProps
}: DatePickerProps) {
  const hasValue = Boolean(parseIsoParts(value));
  return (
    <DatePopover value={value} {...popoverProps}>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        className={cn(
          'group flex w-full min-w-0 items-center gap-2 rounded-xl border border-transparent bg-muted/85 text-left tabular-nums transition-[color,background-color,border-color,box-shadow] duration-150 outline-none cursor-pointer',
          'hover:bg-accent/70 focus-visible:border-border focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-ring/25',
          'data-[state=open]:border-border data-[state=open]:bg-white data-[state=open]:ring-[3px] data-[state=open]:ring-ring/25',
          'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
          size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-3.5 text-base md:text-sm',
          className,
        )}
      >
        <CalendarIcon
          className={cn('shrink-0 text-muted-foreground', size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')}
          aria-hidden="true"
        />
        <span className={cn('min-w-0 flex-1 truncate', hasValue ? 'text-foreground' : 'text-muted-foreground')}>
          {hasValue ? formatShortNaturalDate(value) : placeholder}
        </span>
      </button>
    </DatePopover>
  );
}
