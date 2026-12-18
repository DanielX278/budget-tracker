import * as React from 'react';
import { cn } from '@/lib/utils';
import { isExpenseOverdue } from '@/lib/expense-status';

export interface PaidStatusToggleProps {
  paid: boolean;
  onToggle?: () => void;
  disabled?: boolean;
  date?: string;
  ignored?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  className?: string;
  onMouseEnter?: React.MouseEventHandler<HTMLButtonElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLButtonElement>;
  onFocus?: React.FocusEventHandler<HTMLButtonElement>;
  onBlur?: React.FocusEventHandler<HTMLButtonElement>;
}

/**
 * Modern circular Paid / Unpaid status toggle tuned to the monochrome UI palette:
 * - Paid (Settled): solid primary circle with animated checkmark draw-in & soft spring pop.
 * - Unpaid (Planned): hollow dashed circle with primary hover preview.
 * - Unpaid (Overdue): rose/destructive ring with gentle pulsing halo (distinct from amber unverified rows).
 */
export function PaidStatusToggle({
  paid,
  onToggle,
  disabled = false,
  date,
  ignored = false,
  size = 'md',
  label,
  className,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}: PaidStatusToggleProps) {
  const prevPaidRef = React.useRef(paid);
  const [animatePop, setAnimatePop] = React.useState(false);

  React.useEffect(() => {
    if (paid && !prevPaidRef.current) {
      setAnimatePop(true);
      const timer = setTimeout(() => setAnimatePop(false), 450);
      prevPaidRef.current = paid;
      return () => clearTimeout(timer);
    }
    prevPaidRef.current = paid;
  }, [paid]);

  const overdue = isExpenseOverdue(paid, date, ignored);
  const dims = size === 'sm' ? 'h-[18px] w-[18px]' : 'h-5 w-5';
  const iconDims = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3';

  const title = disabled
    ? paid
      ? 'Paid'
      : 'Unpaid'
    : paid
      ? 'Paid — click to mark unpaid'
      : ignored
        ? 'Off forecast — click to include & mark paid'
        : overdue
          ? 'Overdue unpaid — click to mark paid'
          : 'Planned / unpaid — click to mark paid';

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={paid}
      aria-label={label ?? title}
      title={title}
      disabled={disabled}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onToggle) onToggle();
      }}
      className={cn(
        'group/paid relative inline-flex shrink-0 items-center justify-center rounded-full transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
        dims,
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer active:scale-90',
        paid
          ? cn(
              'bg-primary text-primary-foreground shadow-xs',
              !disabled && 'hover:bg-primary/85',
              animatePop && 'animate-paid-pop',
            )
          : overdue
            ? cn(
                'border-[1.5px] border-destructive/80 bg-background/90 text-destructive',
                !disabled && 'hover:border-primary hover:bg-primary/10 hover:text-primary',
              )
            : cn(
                'border-[1.5px] border-dashed border-foreground/40 bg-background/85 text-foreground/0',
                !disabled && 'hover:border-solid hover:border-primary/80 hover:bg-primary/10 hover:text-primary',
              ),
        className,
      )}
    >
      {/* Gentle pulsing halo for overdue unpaid items */}
      {!paid && overdue && !disabled && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[2px] rounded-full border border-destructive/55 animate-overdue-pulse group-hover/paid:opacity-0"
        />
      )}

      {paid ? (
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className={cn(iconDims, 'stroke-current')}
        >
          <path
            d="M2.25 6.25L4.75 8.75L9.75 3.5"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={animatePop ? 'animate-paid-check' : undefined}
            style={animatePop ? { strokeDasharray: 14, strokeDashoffset: 14 } : undefined}
          />
        </svg>
      ) : overdue ? (
        <>
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-destructive transition-opacity duration-150 group-hover/paid:opacity-0"
          />
          <svg
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            className={cn(iconDims, 'absolute stroke-current opacity-0 transition-opacity duration-150 group-hover/paid:opacity-100')}
          >
            <path
              d="M2.25 6.25L4.75 8.75L9.75 3.5"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </>
      ) : (
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className={cn(
            iconDims,
            'stroke-current opacity-0 transition-opacity duration-150',
            !disabled && 'group-hover/paid:opacity-80',
          )}
        >
          <path
            d="M2.25 6.25L4.75 8.75L9.75 3.5"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}
