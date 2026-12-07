import type { ReactNode } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TopicIllustration } from './InfoIllustrations';
import {
  INFO_TOPICS,
  TOPIC_THEMES,
  type InfoPageId,
  type InfoTopicId,
} from './infoTypes';

export function InfoInlineCode({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <code
      className={cn(
        'font-mono text-[14px] px-1.5 py-0.5 rounded-md bg-foreground/[0.06] text-foreground break-words',
        className,
      )}
    >
      {children}
    </code>
  );
}

export type StatusTone = 'emerald' | 'amber' | 'indigo' | 'neutral';

const DOT_STYLES: Record<StatusTone, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  indigo: 'bg-violet-500',
  neutral: 'bg-foreground/35',
};

export function InfoLiveStatus({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-sm font-medium text-foreground/75',
        className,
      )}
    >
      <span className={cn('h-2 w-2 rounded-full shrink-0', DOT_STYLES[tone])} />
      <span>{children}</span>
    </span>
  );
}

interface InfoHeroBannerProps {
  topicId: InfoTopicId;
  title: string;
  lead: ReactNode;
  status?: ReactNode;
}

export function InfoHeroBanner({
  topicId,
  title,
  lead,
  status,
}: InfoHeroBannerProps) {
  const theme = TOPIC_THEMES[topicId];

  return (
    <header
      className={cn(
        'rounded-3xl px-7 py-8 sm:px-10 sm:py-10 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-6',
        theme.heroBg,
      )}
    >
      <div className="space-y-3.5 max-w-xl">
        {status && <div>{status}</div>}
        <h1 className="text-3xl sm:text-[38px] font-semibold tracking-[-0.025em] leading-[1.12] text-foreground">
          {title}
        </h1>
        <p className="text-base sm:text-[18px] leading-[1.6] text-foreground/75">
          {lead}
        </p>
      </div>

      <div className="shrink-0 self-start sm:self-center">
        <TopicIllustration topicId={topicId} className="w-28 sm:w-36 h-auto" />
      </div>
    </header>
  );
}

interface InfoBlockProps {
  id?: string;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function InfoBlock({
  id,
  title,
  subtitle,
  children,
  className,
}: InfoBlockProps) {
  return (
    <section id={id} className={cn('scroll-mt-24 space-y-6', className)}>
      <div className="space-y-2 max-w-2xl">
        <h2 className="text-[22px] sm:text-2xl font-semibold tracking-[-0.02em] leading-snug text-foreground">
          {title}
        </h2>
        {subtitle && (
          <p className="text-base sm:text-[17px] leading-[1.68] text-muted-foreground">
            {subtitle}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

export function InfoBigSteps({
  topicId,
  steps,
}: {
  topicId: InfoTopicId;
  steps: Array<{ title: string; body: ReactNode }>;
}) {
  const theme = TOPIC_THEMES[topicId];

  return (
    <ol className="space-y-7">
      {steps.map((step, idx) => (
        <li key={step.title} className="flex items-start gap-5">
          <span
            className={cn(
              'text-2xl sm:text-[26px] font-semibold tabular-nums leading-none pt-0.5 shrink-0 select-none',
              theme.accentText,
            )}
          >
            {String(idx + 1).padStart(2, '0')}
          </span>
          <div className="space-y-1.5 min-w-0">
            <h3 className="text-[17px] sm:text-[18px] font-semibold text-foreground leading-snug">
              {step.title}
            </h3>
            <p className="text-base leading-[1.7] text-muted-foreground">
              {step.body}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function InfoCodeBlock({
  label,
  value,
  copied,
  onCopy,
  className,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl bg-muted/50 overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/50">
        <span className="font-mono text-xs font-medium text-muted-foreground truncate">
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-xs gap-1.5 shrink-0"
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

export function InfoNextCard({
  currentId,
  onNavigate,
}: {
  currentId: InfoTopicId;
  onNavigate: (page: InfoPageId) => void;
}) {
  const index = INFO_TOPICS.findIndex((t) => t.id === currentId);
  const next = index >= 0 && index < INFO_TOPICS.length - 1 ? INFO_TOPICS[index + 1] : null;
  if (!next) return null;

  const theme = TOPIC_THEMES[next.id];

  return (
    <footer className="pt-6">
      <button
        type="button"
        onClick={() => onNavigate(next.id)}
        className={cn(
          'group w-full text-left rounded-2xl px-6 py-5 sm:px-7 sm:py-6 flex items-center justify-between gap-5 transition-colors cursor-pointer',
          theme.cardBg,
        )}
      >
        <div className="flex items-center gap-5 min-w-0">
          <TopicIllustration topicId={next.id} className="w-16 sm:w-20 h-auto shrink-0 hidden xs:block sm:block" />
          <div className="space-y-1 min-w-0">
            <p className={cn('text-xs font-semibold uppercase tracking-wider', theme.accentText)}>
              Up next
            </p>
            <p className="text-lg font-semibold text-foreground">{next.title}</p>
            <p className="text-sm sm:text-[15px] text-foreground/70 line-clamp-1">
              {next.summary}
            </p>
          </div>
        </div>
        <ArrowRight className="h-5 w-5 text-foreground/60 group-hover:text-foreground group-hover:translate-x-1 transition-all shrink-0" />
      </button>
    </footer>
  );
}
