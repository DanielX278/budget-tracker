import { Calendar } from 'lucide-react';
import { DatePopover } from '@/components/ui/date-picker';
import { formatNaturalDate } from '@/lib/date-picker-utils';
import { cn } from '@/lib/utils';

interface InlineDateTriggerProps {
  value?: string;
  placeholder: string;
  rangeStart?: string;
  rangeEnd?: string;
  minDate?: string;
  defaultMonthIso?: string;
  onChange: (nextIso: string | undefined) => void;
  ariaLabel: string;
}

function InlineDateTrigger({
  value,
  placeholder,
  rangeStart,
  rangeEnd,
  minDate,
  defaultMonthIso,
  onChange,
  ariaLabel,
}: InlineDateTriggerProps) {
  return (
    <DatePopover
      value={value}
      rangeStart={rangeStart}
      rangeEnd={rangeEnd}
      minDate={minDate}
      defaultMonth={defaultMonthIso}
      clearable
      onChange={(iso) => onChange(iso || undefined)}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center rounded text-sm leading-snug transition-colors cursor-pointer underline underline-offset-4',
          value
            ? 'text-foreground/85 decoration-foreground/40 hover:text-foreground hover:decoration-foreground font-medium'
            : 'text-muted-foreground decoration-dashed decoration-muted-foreground/60 hover:text-foreground hover:decoration-foreground'
        )}
      >
        {value ? formatNaturalDate(value) : placeholder}
      </button>
    </DatePopover>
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
    <div className="inline-flex flex-wrap items-center gap-1.5 text-sm leading-snug text-muted-foreground">
      <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
      <span>From</span>
      <InlineDateTrigger
        value={startDate}
        placeholder="start date"
        rangeStart={startDate}
        rangeEnd={endDate}
        defaultMonthIso={endDate}
        onChange={handleStartChange}
        ariaLabel="Select project start date"
      />
      <span>to</span>
      <InlineDateTrigger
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
