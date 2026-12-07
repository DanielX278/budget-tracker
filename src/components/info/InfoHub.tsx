import { useState, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  PlayCircle,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { TopicIllustration } from './InfoIllustrations';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';
import { InfoLiveStatus, type StatusTone } from './InfoPrimitives';
import {
  CORE_TOPICS,
  INFO_TOPICS,
  OWNER_TOPICS,
  TOPIC_THEMES,
  type InfoTopicAnchor,
  type InfoTopicId,
  type InfoTopicMeta,
} from './infoTypes';

interface TopicLiveStatus {
  tone: StatusTone;
  label: string;
}

interface InfoHubProps {
  statuses: Record<InfoTopicId, TopicLiveStatus>;
  onSelectTopic: (topicId: InfoTopicId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  onLaunchOnboarding: () => void;
  onResumeOnboarding?: () => void;
  onBack: () => void;
  onSwitchToLegacy: () => void;
}

interface SearchResult {
  topic: InfoTopicMeta;
  matchedAnchors: InfoTopicAnchor[];
}

export function InfoHub({
  statuses,
  onSelectTopic,
  onOpenSettings,
  onLaunchOnboarding,
  onResumeOnboarding,
  onBack,
  onSwitchToLegacy,
}: InfoHubProps) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();

  const searchResults = useMemo<SearchResult[] | null>(() => {
    if (!normalizedQuery) return null;
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

    return INFO_TOPICS.reduce<SearchResult[]>((acc, topic) => {
      const haystack = [
        topic.title,
        topic.summary,
        ...topic.keywords,
        ...topic.anchors.flatMap((a) => [a.label, ...a.keywords]),
      ]
        .join(' ')
        .toLowerCase();

      if (!tokens.every((tok) => haystack.includes(tok))) return acc;

      const matchedAnchors = topic.anchors.filter((anchor) => {
        const anchorText = `${anchor.label} ${anchor.keywords.join(' ')}`.toLowerCase();
        return tokens.some((tok) => anchorText.includes(tok));
      });

      acc.push({ topic, matchedAnchors });
      return acc;
    }, []);
  }, [normalizedQuery]);

  const ownerTopic = OWNER_TOPICS[0];
  const ownerTheme = ownerTopic ? TOPIC_THEMES[ownerTopic.id] : null;

  return (
    <div className="max-w-5xl mx-auto pb-20 space-y-12">
      {/* Paused onboarding banner */}
      {onResumeOnboarding && (
        <div className="rounded-2xl bg-emerald-500/[0.1] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PlayCircle className="h-5 w-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <p className="text-base font-medium text-foreground">
              First-time setup is paused — resume anytime.
            </p>
          </div>
          <Button onClick={onResumeOnboarding} size="sm" className="shrink-0">
            Resume Setup Wizard
          </Button>
        </div>
      )}

      {/* Open Editorial Header */}
      <header className="space-y-7">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.1] text-foreground">
              Help &amp; Setup
            </h1>
            <p className="text-base sm:text-[18px] text-muted-foreground leading-[1.6] max-w-xl">
              Short, clear guides for each part of Budget Tracker. Pick a topic to jump right in.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="gap-1.5 text-muted-foreground hover:text-foreground shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to App</span>
          </Button>
        </div>

        {/* Clean Pill Search Bar */}
        <div className="relative max-w-lg">
          <Search className="h-4 w-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search anything (Apple Pay, receipts, Siri, backup…)"
            aria-label="Search help topics"
            className="pl-11 pr-10 h-12 text-base rounded-full bg-muted/50 border-transparent focus-visible:border-border focus-visible:bg-background"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 rounded-full cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Search Results vs Illustrated Bento Hub */}
      {searchResults !== null ? (
        <section aria-label="Search results" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">
              {searchResults.length === 0
                ? 'No matching topics'
                : `${searchResults.length} matching ${searchResults.length === 1 ? 'topic' : 'topics'}`}
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
            >
              Show all topics
            </button>
          </div>

          {searchResults.length === 0 ? (
            <div className="rounded-2xl bg-muted/40 p-10 text-center space-y-2">
              <p className="text-base font-semibold text-foreground">
                Nothing matched &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-base text-muted-foreground">
                Try <span className="font-medium text-foreground">Apple Pay</span>,{' '}
                <span className="font-medium text-foreground">receipts</span>,{' '}
                <span className="font-medium text-foreground">Gemini</span>, or{' '}
                <span className="font-medium text-foreground">backup</span>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {searchResults.map(({ topic, matchedAnchors }) => {
                const theme = TOPIC_THEMES[topic.id];
                const status = statuses[topic.id];
                return (
                  <div
                    key={topic.id}
                    className={cn('rounded-2xl p-6 transition-colors space-y-3', theme.cardBg)}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTopic(topic.id, matchedAnchors[0]?.id)}
                      className="w-full text-left flex items-center justify-between gap-5 group cursor-pointer"
                    >
                      <div className="flex items-center gap-5 min-w-0">
                        <TopicIllustration topicId={topic.id} className="w-20 h-auto shrink-0 hidden sm:block" />
                        <div className="space-y-1.5 min-w-0">
                          <h2 className="text-xl font-semibold text-foreground">{topic.title}</h2>
                          <p className="text-base text-foreground/75 leading-relaxed">{topic.summary}</p>
                          <InfoLiveStatus tone={status.tone}>{status.label}</InfoLiveStatus>
                        </div>
                      </div>
                      <ArrowRight className="h-5 w-5 text-foreground/50 group-hover:text-foreground group-hover:translate-x-1 transition-all shrink-0" />
                    </button>

                    {matchedAnchors.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 sm:pl-25">
                        {matchedAnchors.map((anchor) => (
                          <button
                            key={anchor.id}
                            type="button"
                            onClick={() => onSelectTopic(topic.id, anchor.id)}
                            className="rounded-full bg-background/80 hover:bg-background px-3.5 py-1 text-sm font-medium text-foreground transition-colors cursor-pointer"
                          >
                            {anchor.label} →
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* 5 Color-Washed Illustrated Bento Cards (2+1 top row, 1+1+1 bottom row — balanced!) */}
          <section aria-label="Help topics" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {CORE_TOPICS.map((topic, idx) => {
              const theme = TOPIC_THEMES[topic.id];
              const status = statuses[topic.id];
              const isFeatured = idx === 0;

              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => onSelectTopic(topic.id)}
                  className={cn(
                    'group text-left rounded-3xl p-7 transition-all duration-200 cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'flex flex-col justify-between gap-6',
                    theme.cardBg,
                    isFeatured && 'md:col-span-2 lg:col-span-2',
                  )}
                >
                  <div
                    className={cn(
                      'flex gap-5',
                      isFeatured
                        ? 'flex-col sm:flex-row sm:items-center justify-between'
                        : 'flex-col',
                    )}
                  >
                    <TopicIllustration
                      topicId={topic.id}
                      className={cn(
                        'h-auto shrink-0 transition-transform duration-200 group-hover:scale-[1.03]',
                        isFeatured ? 'w-28 sm:w-36 sm:order-2' : 'w-24',
                      )}
                    />
                    <div className="space-y-2 max-w-md">
                      <h2 className="text-[21px] sm:text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                        {topic.title}
                      </h2>
                      <p className="text-[15.5px] leading-[1.6] text-foreground/70">
                        {topic.summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <InfoLiveStatus tone={status.tone}>{status.label}</InfoLiveStatus>
                    <ArrowRight className="h-4 w-4 text-foreground/45 group-hover:text-foreground group-hover:translate-x-1 transition-all shrink-0" />
                  </div>
                </button>
              );
            })}
          </section>

          {/* Quiet Owner & Utility Footer */}
          <section aria-label="Owners and utilities" className="pt-8 border-t border-border/60 space-y-6">
            {ownerTopic && ownerTheme && (
              <button
                type="button"
                onClick={() => onSelectTopic(ownerTopic.id)}
                className={cn(
                  'group w-full text-left rounded-2xl px-6 py-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer',
                  ownerTheme.cardBg,
                )}
              >
                <div className="flex items-center gap-5 min-w-0">
                  <TopicIllustration topicId={ownerTopic.id} className="w-16 h-auto shrink-0" />
                  <div className="space-y-0.5 min-w-0">
                    <p className={cn('text-xs font-semibold uppercase tracking-wider', ownerTheme.accentText)}>
                      For App Owners
                    </p>
                    <p className="text-lg font-semibold text-foreground">{ownerTopic.title}</p>
                    <p className="text-[15px] text-foreground/70">{ownerTopic.summary}</p>
                  </div>
                </div>
                <ArrowRight className="h-5 w-5 text-foreground/45 group-hover:text-foreground group-hover:translate-x-1 transition-all shrink-0" />
              </button>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onResumeOnboarding ?? onLaunchOnboarding}
                  className="gap-1.5"
                >
                  <PlayCircle className="h-4 w-4" />
                  {onResumeOnboarding ? 'Resume Setup Wizard' : 'Run Setup Wizard'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenSettings('general')}
                  className="gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </Button>
              </div>

              <button
                type="button"
                onClick={onSwitchToLegacy}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <BookOpen className="h-4 w-4" />
                <span>Legacy single-page reference</span>
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
