import { useState, useMemo } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseIsoParts(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]); // 1-12
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Formats an ISO date (YYYY-MM-DD) as "Monday 30 November" (appending year if not the current year).
 */
function formatNaturalProjectDate(iso?: string, referenceYear?: number): string {
  const parts = parseIsoParts(iso);
  if (!parts) return '';
  const local = new Date(parts.year, parts.month - 1, parts.day);
  const weekday = WEEKDAY_NAMES[local.getDay()];
  const month = MONTH_NAMES[parts.month - 1];
  const currentYear = referenceYear ?? new Date().getFullYear();
  if (parts.year !== currentYear) {
    return `${weekday} ${parts.day} ${month} ${parts.year}`;
  }
  return `${weekday} ${parts.day} ${month}`;
}

interface MiniCalendarPopoverProps {
  value?: string;
  placeholder: string;
  rangeStart?: string;
  rangeEnd?: string;
  minDate?: string;
  defaultMonthIso?: string;
  onChange: (nextIso: string | undefined) => void;
  ariaLabel: string;
}

function MiniCalendarPopover({
  value,
  placeholder,
  rangeStart,
  rangeEnd,
  minDate,
  defaultMonthIso,
  onChange,
  ariaLabel,
}: MiniCalendarPopoverProps) {
  const [open, setOpen] = useState(false);

  const initialParts = useMemo(() => {
    const fromVal = parseIsoParts(value) ?? parseIsoParts(defaultMonthIso);
    if (fromVal) return { year: fromVal.year, monthIndex: fromVal.month - 1 };
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }, [value, defaultMonthIso]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.monthIndex);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setViewYear(initialParts.year);
      setViewMonth(initialParts.monthIndex);
    }
    setOpen(nextOpen);
  };

  const todayIso = useMemo(() => getTodayIso(), []);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ..., Sat(6) -> 5
    const leadingBlanks = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(y => y - 1);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(y => y + 1);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const handleSelectDay = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const handleClear = () => {
    onChange(undefined);
    setOpen(false);
  };

  const handleToday = () => {
    if (minDate && todayIso < minDate) {
      const parts = parseIsoParts(minDate);
      if (parts) {
        setViewYear(parts.year);
        setViewMonth(parts.month - 1);
      }
      return;
    }
    onChange(todayIso);
    setOpen(false);
  };

  const displayLabel = value ? formatNaturalProjectDate(value) : placeholder;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            'inline-flex items-center rounded px-0.5 py-0.5 text-xs transition-colors cursor-pointer underline underline-offset-4',
            value
              ? 'text-muted-foreground decoration-muted-foreground/60 hover:text-foreground hover:decoration-foreground font-medium'
              : 'text-muted-foreground/70 decoration-dashed decoration-muted-foreground/40 hover:text-muted-foreground hover:decoration-muted-foreground'
          )}
        >
          {displayLabel}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start" onClick={(e) => e.stopPropagation()}>
        {/* Month navigation */}
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-semibold text-foreground select-none">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-0.5 mb-1">
          {WEEKDAY_SHORT.map(wd => (
            <div
              key={wd}
              className="text-center text-[11px] font-medium text-muted-foreground py-0.5 select-none"
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-0.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`blank-${idx}`} className="h-7" />;
            }
            const isSelected = cell.iso === value;
            const isToday = cell.iso === todayIso;
            const isDisabled = Boolean(minDate && cell.iso < minDate);
            const isInRange = Boolean(
              rangeStart &&
              rangeEnd &&
              cell.iso >= rangeStart &&
              cell.iso <= rangeEnd &&
              !isSelected
            );
            const isRangeEndpoint = cell.iso === rangeStart || cell.iso === rangeEnd;

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelectDay(cell.iso)}
                className={cn(
                  'h-7 w-full rounded-full text-xs tabular-nums transition-colors flex items-center justify-center select-none',
                  isDisabled
                    ? 'text-muted-foreground/30 cursor-not-allowed'
                    : 'cursor-pointer',
                  isSelected
                    ? 'bg-primary text-primary-foreground font-semibold hover:bg-primary/90'
                    : isInRange
                      ? 'bg-sky-100/80 text-sky-900 hover:bg-sky-100'
                      : !isDisabled && 'hover:bg-accent text-foreground',
                  isRangeEndpoint && !isSelected && 'ring-1 ring-primary/30 font-medium',
                  isToday && !isSelected && 'font-semibold underline decoration-primary/70 underline-offset-2'
                )}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-border/50">
          <button
            type="button"
            onClick={handleToday}
            disabled={Boolean(minDate && todayIso < minDate)}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Today
          </button>
          {value ? (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              <X className="h-3 w-3" /> Clear
            </button>
          ) : (
            <span className="text-[11px] text-muted-foreground">Pick a date</span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface ProjectDateRangeProps {
  startDate?: string;
  endDate?: string;
  onChange: (startDate: string | undefined, endDate: string | undefined) => void;
}

export function ProjectDateRange({ startDate, endDate, onChange }: ProjectDateRangeProps) {
  const handleStartChange = (nextStart: string | undefined) => {
    // If new start date is after existing end date, shift endDate to undefined so range stays valid
    const nextEnd = nextStart && endDate && endDate < nextStart ? undefined : endDate;
    onChange(nextStart, nextEnd);
  };

  const handleEndChange = (nextEnd: string | undefined) => {
    onChange(startDate, nextEnd);
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <Calendar className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0 mr-0.5" />
      <span>From</span>
      <MiniCalendarPopover
        value={startDate}
        placeholder="start date"
        rangeStart={startDate}
        rangeEnd={endDate}
        defaultMonthIso={endDate}
        onChange={handleStartChange}
        ariaLabel="Select project start date"
      />
      <span>to</span>
      <MiniCalendarPopover
        value={endDate}
        placeholder="end date"
        rangeStart={startDate}
        rangeEnd={endDate}
        minDate={startDate}
        defaultMonthIso={startDate}
        onChange={handleEndChange}
        ariaLabel="Select project end date"
      />
    </div>
  );
}
