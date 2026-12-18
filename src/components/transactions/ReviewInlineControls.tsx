import { useState, type ReactNode } from 'react';
import { Calendar, Check, ChevronDown, FolderOpen, MoreHorizontal, ShieldAlert, Tag, X, type LucideIcon } from 'lucide-react';
import type { Currency } from '@/lib/types';
import type { ProjectSuggestion } from '@/lib/project-matcher';
import type { ReviewUrgency } from '@/lib/review-reasons';
import { formatCurrency, formatCurrencyLabel } from '@/lib/currency-service';
import { cn, formatDisplayDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export function ReviewUrgencyDot({
  urgency,
  isOverdueOrMissing,
  className,
}: {
  urgency: ReviewUrgency;
  isOverdueOrMissing?: boolean;
  className?: string;
}) {
  const tone =
    urgency === 'critical'
      ? isOverdueOrMissing
        ? 'bg-rose-600'
        : 'bg-amber-600'
      : urgency === 'check'
        ? 'bg-amber-500/80'
        : 'bg-foreground/25';

  return (
    <span
      aria-hidden="true"
      className={cn('inline-block h-2 w-2 rounded-full shrink-0', tone, className)}
    />
  );
}

interface InlineAmountControlProps {
  amount: number;
  currency: Currency;
  prefix: string;
  colorClass: string;
  needsAttention?: boolean;
  isMissing?: boolean;
  onSave: (nextAmount: number) => void;
  className?: string;
}

export function InlineAmountControl({
  amount,
  currency,
  prefix,
  colorClass,
  needsAttention = false,
  isMissing = false,
  onSave,
  className,
}: InlineAmountControlProps) {
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState(amount > 0 ? String(amount) : '');

  const setOpen = (next: boolean) => {
    if (next) setDraft(amount > 0 ? String(amount) : '');
    setOpenState(next);
  };

  const handleCommit = () => {
    const normalized = draft.replace(',', '.').trim();
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    if (rounded !== amount) {
      onSave(rounded);
    }
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          title="Click to adjust amount"
          className={cn(
            'inline-flex items-center justify-end gap-1.5 rounded-full px-2 py-0.5 text-[15px] font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isMissing
              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100/80'
              : 'hover:bg-black/5',
            !isMissing && colorClass,
            className,
          )}
        >
          <span
            className={cn(
              needsAttention && !isMissing && 'underline decoration-dotted decoration-foreground/30 underline-offset-4',
            )}
          >
            {isMissing ? `${formatCurrencyLabel(currency)} 0.00` : `${prefix}${formatCurrency(amount, currency)}`}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-56 p-3 space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">Amount</span>
          <span className="font-mono text-xs font-medium text-muted-foreground">{formatCurrencyLabel(currency)}</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCommit();
          }}
          className="flex items-center gap-1.5"
        >
          <Input
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="0.00"
            className="h-8 text-sm font-medium tabular-nums"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button type="submit" size="sm" className="h-8 px-3 text-xs shrink-0">
            Save
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

interface InlineDateControlProps {
  date: string;
  needsAttention?: boolean;
  onSave: (nextDate: string) => void;
  /** Custom trigger content (e.g. the row's micro-question). Replaces the calendar + date label. */
  label?: ReactNode;
  className?: string;
}

function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export function InlineDateControl({
  date,
  needsAttention = false,
  onSave,
  label,
  className,
}: InlineDateControlProps) {
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState(date);

  const setOpen = (next: boolean) => {
    if (next) setDraft(date);
    setOpenState(next);
  };

  const todayISO = new Date().toISOString().split('T')[0];
  const nextWeekISO = addDaysISO(todayISO, 7);

  const commit = (val: string) => {
    if (!val || val === date) {
      setOpen(false);
      return;
    }
    onSave(val);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          title={`Scheduled ${formatDisplayDate(date)} — click to reschedule`}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 -ml-1.5 tabular-nums transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
            label ? '' : 'text-xs',
            needsAttention
              ? 'text-rose-700 font-medium hover:bg-rose-50'
              : 'text-foreground/65 hover:text-foreground hover:bg-black/5',
            className,
          )}
        >
          {label ?? (
            <>
              <Calendar className="h-3 w-3 opacity-75 shrink-0" />
              <span>{formatDisplayDate(date)}</span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-60 p-3 space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs font-medium text-muted-foreground block">
          Change or reschedule date
        </span>
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="h-8 text-xs tabular-nums flex-1"
          />
          <Button
            type="button"
            size="sm"
            className="h-8 px-2.5 text-xs shrink-0"
            onClick={() => commit(draft)}
          >
            Set
          </Button>
        </div>
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => commit(todayISO)}
            className="rounded-full bg-muted hover:bg-accent px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => commit(nextWeekISO)}
            className="rounded-full bg-muted hover:bg-accent px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
          >
            +1 week
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface InlineProjectSuggestionPillProps {
  suggestion: ProjectSuggestion;
  onApply: (projectId: string, estimateBudgetId?: string) => void;
  onDismiss: () => void;
  /** Text-only variant for secondary cues inside dense review rows. */
  quiet?: boolean;
}

export function InlineProjectSuggestionPill({
  suggestion,
  onApply,
  onDismiss,
  quiet = false,
}: InlineProjectSuggestionPillProps) {
  const [open, setOpen] = useState(false);
  const { project, recommendedEstimate, estimateMatchReason, otherEstimates } = suggestion;
  const isEmergencyFallback = Boolean(
    recommendedEstimate?.isEmergency || estimateMatchReason === 'emergency-fallback',
  );
  const hasChoices = Boolean(recommendedEstimate) || otherEstimates.length > 0;

  const pillLabel = recommendedEstimate
    ? `${project.name} › ${recommendedEstimate.description}`
    : project.name;

  if (quiet) {
    return (
      <span className="inline-flex items-center text-teal-800" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onApply(project.id, recommendedEstimate?.id)}
          title={`Add to ${pillLabel}`}
          className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-medium hover:bg-teal-50 transition-colors cursor-pointer max-w-[160px]"
        >
          <FolderOpen className="h-3 w-3 shrink-0 opacity-80" />
          <span className="truncate">{project.name}?</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          title="Not this project"
          aria-label={`Dismiss ${project.name} suggestion`}
          className="rounded-full p-0.5 opacity-60 hover:opacity-100 hover:bg-teal-50 transition cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      </span>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full text-xs font-medium transition-colors max-w-[230px]',
        isEmergencyFallback
          ? 'bg-rose-50 text-rose-800'
          : 'bg-teal-50 text-teal-800',
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => onApply(project.id, recommendedEstimate?.id)}
        title={`Click to assign to ${pillLabel}`}
        className={cn(
          'inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-l-full cursor-pointer transition-colors min-w-0',
          isEmergencyFallback ? 'hover:bg-rose-100/80' : 'hover:bg-teal-100/80',
        )}
      >
        {isEmergencyFallback ? (
          <ShieldAlert className="h-3 w-3 shrink-0 text-rose-700" />
        ) : (
          <FolderOpen className="h-3 w-3 shrink-0 text-teal-700" />
        )}
        <span className="truncate">{pillLabel}?</span>
      </button>

      {hasChoices && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Choose project or budget"
              title="Choose budget inside project"
              className={cn(
                'px-1 py-0.5 cursor-pointer transition-colors',
                isEmergencyFallback ? 'hover:bg-rose-100/80 text-rose-700' : 'hover:bg-teal-100/80 text-teal-700',
              )}
            >
              <ChevronDown className="h-3 w-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 p-2 space-y-1">
            <p className="px-2 py-1 text-xs font-medium text-muted-foreground truncate">
              Assign to {project.name}
            </p>
            {recommendedEstimate && (
              <button
                type="button"
                onClick={() => {
                  onApply(project.id, recommendedEstimate.id);
                  setOpen(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-lg bg-teal-50/80 hover:bg-teal-50 text-teal-900 font-medium cursor-pointer text-left"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Tag className="h-3 w-3 shrink-0 text-teal-700" />
                  <span className="truncate">{recommendedEstimate.description}</span>
                </span>
                <Check className="h-3 w-3 shrink-0 text-teal-700" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onApply(project.id, undefined);
                setOpen(false);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs rounded-lg hover:bg-muted text-foreground cursor-pointer text-left"
            >
              <FolderOpen className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span>Project only</span>
            </button>
            {otherEstimates.slice(0, 5).map((est) => (
              <button
                key={est.id}
                type="button"
                onClick={() => {
                  onApply(project.id, est.id);
                  setOpen(false);
                }}
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs rounded-lg hover:bg-muted text-foreground cursor-pointer text-left truncate"
              >
                <Tag className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{est.description}</span>
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}

      <button
        type="button"
        onClick={onDismiss}
        title="Not this project"
        aria-label={`Dismiss ${project.name} suggestion`}
        className={cn(
          'pr-2 pl-1 py-0.5 rounded-r-full cursor-pointer transition-colors',
          isEmergencyFallback ? 'hover:bg-rose-100/80 text-rose-700' : 'hover:bg-teal-100/80 text-teal-700',
        )}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export interface RowActionItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
}

/** Collapses secondary row tools (edit, link, merge, delete) behind a single quiet "⋯" trigger. */
export function RowActionsMenu({ items, className }: { items: RowActionItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="More actions"
          title="More actions"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex h-7 w-7 items-center justify-center rounded-full text-foreground/55 hover:text-foreground hover:bg-black/5 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 p-1.5" onClick={(e) => e.stopPropagation()}>
        {items.map(({ label, icon: Icon, onSelect, destructive }) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              setOpen(false);
              onSelect();
            }}
            className={cn(
              'w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-left transition-colors cursor-pointer',
              destructive ? 'text-rose-700 hover:bg-rose-50' : 'text-foreground hover:bg-muted',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
            {label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
