import { ArrowRight, PlayCircle, Settings } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Button } from '@/components/ui/button';
import {
  InfoBigSteps,
  InfoBlock,
  InfoHeroBanner,
  InfoInlineCode,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';
import type { InfoPageId } from '../infoTypes';

interface GettingStartedPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
  onLaunchOnboarding: () => void;
  onResumeOnboarding?: () => void;
}

const APP_AREAS = [
  {
    name: 'Dashboard',
    accent: 'text-emerald-700 dark:text-emerald-300',
    desc: 'See your total cash, upcoming bills, and multi-month balance forecast at a glance.',
  },
  {
    name: 'Transactions',
    accent: 'text-sky-700 dark:text-sky-300',
    desc: 'Log spending, recurring bills, and quickly approve items captured from your phone.',
  },
  {
    name: 'Projects',
    accent: 'text-amber-700 dark:text-amber-300',
    desc: 'Budget trips or events with estimates and safety buffers that fold cleanly into your forecast.',
  },
  {
    name: 'Analytics',
    accent: 'text-violet-700 dark:text-violet-300',
    desc: 'Track monthly cashflow trends, top categories, and how your projects compare to budget.',
  },
];

export function GettingStartedPage({
  onNavigate,
  onOpenSettings,
  onLaunchOnboarding,
  onResumeOnboarding,
}: GettingStartedPageProps) {
  const { baseCurrency, currencyMode, accounts } = useData();

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="getting-started"
        title="Getting Started"
        lead="Track accounts in any currency and see one clear cashflow forecast—all privately on your device."
        status={
          <InfoLiveStatus tone="emerald">
            {baseCurrency} · {currencyMode === 'live' ? 'Live rates' : 'Fixed rates'} · {accounts.length}{' '}
            {accounts.length === 1 ? 'account' : 'accounts'}
          </InfoLiveStatus>
        }
      />

      {/* 3 Quick Steps */}
      <InfoBlock id="quick-setup" title="Up and running in 3 steps">
        <InfoBigSteps
          topicId="getting-started"
          steps={[
            {
              title: 'Pick your main currency',
              body: (
                <>
                  Choose your base currency in <strong className="font-medium text-foreground">Settings → General</strong>. Foreign accounts convert automatically.
                </>
              ),
            },
            {
              title: 'Add your real accounts',
              body: (
                <>
                  Mirror your banks and wallets under <strong className="font-medium text-foreground">Accounts</strong> (e.g.{' '}
                  <InfoInlineCode>Revolut</InfoInlineCode>, <InfoInlineCode>UBS</InfoInlineCode>,{' '}
                  <InfoInlineCode>Cash</InfoInlineCode>) so phone captures match automatically.
                </>
              ),
            },
            {
              title: 'Reconcile whenever you like',
              body: (
                <>
                  Use <strong className="font-medium text-foreground">Reconcile Balances</strong> anytime to snap totals back to your real bank—no double-counting.
                </>
              ),
            },
          ]}
        />

        {/* Mini visual currency preview */}
        <div className="rounded-2xl bg-emerald-500/[0.08] dark:bg-emerald-400/[0.09] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {['EUR', 'CHF', 'USD', '+28 more'].map((code) => (
              <span
                key={code}
                className="rounded-full bg-background/90 px-3 py-1 text-sm font-mono font-medium text-foreground shadow-2xs"
              >
                {code}
              </span>
            ))}
          </div>
          <ArrowRight className="h-4 w-4 text-emerald-700 dark:text-emerald-300 shrink-0 hidden sm:block" />
          <div className="text-base font-semibold text-emerald-800 dark:text-emerald-200">
            One unified {baseCurrency} forecast
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button onClick={onResumeOnboarding ?? onLaunchOnboarding} className="gap-2">
            <PlayCircle className="h-4 w-4" />
            {onResumeOnboarding ? 'Resume Setup Wizard' : 'Run Setup Wizard'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => onOpenSettings('general')}
            className="gap-2"
          >
            <Settings className="h-4 w-4" />
            General Settings
          </Button>
        </div>
      </InfoBlock>

      {/* Open Borderless 4-Area Tour */}
      <InfoBlock
        id="app-tour"
        title="The 4 main tabs"
        subtitle="Everything in the top bar has one clear job."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-7 pt-1">
          {APP_AREAS.map((area) => (
            <div key={area.name} className="space-y-1.5">
              <h3 className={`text-lg font-semibold ${area.accent}`}>{area.name}</h3>
              <p className="text-base leading-[1.68] text-muted-foreground">{area.desc}</p>
            </div>
          ))}
        </div>
      </InfoBlock>

      <InfoNextCard currentId="getting-started" onNavigate={onNavigate} />
    </article>
  );
}
