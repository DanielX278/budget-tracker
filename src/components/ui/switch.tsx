import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  size?: 'sm' | 'default';
}

export function Switch({
  checked,
  onCheckedChange,
  size = 'sm',
  className,
  disabled,
  ...props
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-4 w-7' : 'h-5 w-9',
        checked ? 'bg-foreground' : 'bg-muted-foreground/30',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'inline-block rounded-full bg-background shadow-xs transition-transform',
          size === 'sm' ? 'h-3 w-3' : 'h-4 w-4',
          checked
            ? size === 'sm' ? 'translate-x-3.5' : 'translate-x-4.5'
            : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export interface SwitchPillProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function SwitchPill({
  label,
  checked,
  onCheckedChange,
  className,
  disabled,
  ...props
}: SwitchPillProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
        checked
          ? 'border-border/80 bg-background text-foreground shadow-xs'
          : 'border-border/60 bg-muted/40 text-muted-foreground hover:text-foreground',
        className,
      )}
      {...props}
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-foreground' : 'bg-muted-foreground/30',
        )}
      >
        <span
          className={cn(
            'inline-block h-3 w-3 rounded-full bg-background shadow-xs transition-transform',
            checked ? 'translate-x-3.5' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  );
}
