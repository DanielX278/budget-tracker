import type { ReactNode } from 'react';
import { Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function InlineCode({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <code
      className={cn(
        'font-mono text-[13px] px-1.5 py-0.5 rounded bg-muted/80 text-foreground border border-border/60 break-words',
        className,
      )}
    >
      {children}
    </code>
  );
}

interface ChapterHeaderProps {
  number: string;
  title: string;
  lead: ReactNode;
  status?: ReactNode;
}

export function ChapterHeader({ number, title, lead, status }: ChapterHeaderProps) {
  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Chapter {number}
        </span>
        {status && <div>{status}</div>}
      </div>
      <h2 className="font-serif text-3xl sm:text-[36px] font-medium leading-[1.15] tracking-[-0.015em] text-foreground">
        {title}
      </h2>
      <p className="text-base sm:text-[17px] leading-[1.7] text-foreground/75 max-w-2xl">
        {lead}
      </p>
    </header>
  );
}

interface EditorialStepsProps {
  steps: ReactNode[];
  className?: string;
}

export function EditorialSteps({ steps, className }: EditorialStepsProps) {
  return (
    <ol className={cn('space-y-4', className)}>
      {steps.map((step, idx) => (
        <li key={idx} className="flex gap-4 items-start">
          <span className="font-mono text-xs font-semibold text-foreground/60 bg-muted/80 border border-border/70 rounded-full w-7 h-7 shrink-0 flex items-center justify-center mt-0.5">
            {idx + 1}
          </span>
          <div className="text-[15px] leading-[1.7] text-foreground/85 min-w-0 flex-1">
            {step}
          </div>
        </li>
      ))}
    </ol>
  );
}

interface CalloutRailProps {
  title?: string;
  children: ReactNode;
  tone?: 'neutral' | 'emerald' | 'amber' | 'sky';
  className?: string;
}

const TONE_BORDER: Record<NonNullable<CalloutRailProps['tone']>, string> = {
  neutral: 'border-foreground/30',
  emerald: 'border-emerald-500/70',
  amber: 'border-amber-500/70',
  sky: 'border-sky-500/70',
};

export function CalloutRail({ title, children, tone = 'neutral', className }: CalloutRailProps) {
  return (
    <div className={cn('border-l-2 pl-5 py-1 space-y-1.5', TONE_BORDER[tone], className)}>
      {title && (
        <p className="text-sm font-semibold tracking-tight text-foreground">
          {title}
        </p>
      )}
      <div className="text-[15px] leading-[1.7] text-foreground/80">
        {children}
      </div>
    </div>
  );
}

interface CodeBlockProps {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  className?: string;
}

export function CodeBlock({ label, value, copied, onCopy, className }: CodeBlockProps) {
  return (
    <div className={cn('rounded-lg border border-border/80 bg-muted/30 overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-border/60 bg-muted/40">
        <span className="font-mono text-xs font-medium text-foreground/75 truncate">
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-xs gap-1.5 shrink-0 text-foreground/80 hover:text-foreground"
          onClick={onCopy}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="p-4 text-[13px] leading-relaxed font-mono text-foreground/90 overflow-x-auto">
        {value}
      </pre>
    </div>
  );
}

interface StatusPillProps {
  tone: 'emerald' | 'amber' | 'neutral' | 'indigo';
  children: ReactNode;
}

const PILL_STYLES: Record<StatusPillProps['tone'], { dot: string; text: string }> = {
  emerald: { dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  amber: { dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
  indigo: { dot: 'bg-indigo-500', text: 'text-indigo-700 dark:text-indigo-400' },
  neutral: { dot: 'bg-muted-foreground/60', text: 'text-muted-foreground' },
};

export function StatusPill({ tone, children }: StatusPillProps) {
  const s = PILL_STYLES[tone];
  return (
    <span className={cn('inline-flex items-center gap-2 text-xs font-medium font-mono', s.text)}>
      <span className={cn('w-2 h-2 rounded-full shrink-0', s.dot)} />
      {children}
    </span>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  meta?: string;
}

interface UnderlineTabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

export function UnderlineTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: UnderlineTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-x-6 gap-y-2 border-b border-border/80"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={cn(
              'relative pb-3 text-[15px] font-medium transition-colors cursor-pointer flex items-center gap-2',
              active
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground/80',
            )}
          >
            <span>{opt.label}</span>
            {opt.meta && (
              <span className="font-mono text-[11px] text-muted-foreground font-normal">
                {opt.meta}
              </span>
            )}
            {active && (
              <span className="absolute inset-x-0 -bottom-px h-0.5 bg-foreground rounded-full" />
            )}
          </button>
        );
      })}
    </div>
  );
}
