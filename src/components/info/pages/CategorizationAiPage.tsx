import { ArrowRight, RefreshCw, Sparkles } from 'lucide-react';
import { DEFAULT_AI_MODEL } from '@/lib/categorizer';
import { Button } from '@/components/ui/button';
import {
  InfoBlock,
  InfoHeroBanner,
  InfoInlineCode,
  InfoLiveStatus,
  InfoNextCard,
} from '../InfoPrimitives';
import type { InfoPageId } from '../infoTypes';
import type { SettingsTabInput } from '@/components/settings/settingsTypes';

interface CategorizationAiPageProps {
  onNavigate: (page: InfoPageId, anchorId?: string) => void;
  onOpenSettings: (tab: SettingsTabInput) => void;
}

export function CategorizationAiPage({
  onNavigate,
  onOpenSettings,
}: CategorizationAiPageProps) {
  const aiToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('budgetTracker_aiToken') || '' : '';
  const byoAiActive = Boolean(aiToken.trim());

  return (
    <article className="space-y-14">
      <InfoHeroBanner
        topicId="categorization-ai"
        title="Smart Rules & AI"
        lead="Keyword rules and offline receipt reading work out of the box—add your own free Gemini key only if you want extra help."
        status={
          <InfoLiveStatus tone={byoAiActive ? 'indigo' : 'emerald'}>
            {byoAiActive ? 'Your free Gemini key is active' : '100% local (keywords + offline OCR)'}
          </InfoLiveStatus>
        }
      />

      {/* Crisp Mini Visual Preview */}
      <div className="rounded-2xl bg-violet-500/[0.08] dark:bg-violet-400/[0.09] px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="rounded-xl bg-background/90 px-4 py-3 shadow-2xs space-y-0.5">
          <p className="text-xs font-medium text-muted-foreground">Incoming capture</p>
          <p className="text-base font-semibold text-foreground">Esselunga · €42.80</p>
        </div>

        <div className="flex items-center gap-2 text-sm font-medium text-violet-700 dark:text-violet-300">
          <ArrowRight className="h-4 w-4 shrink-0" />
          <span>Local rules first</span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600 text-white px-4 py-2 text-sm font-semibold shadow-2xs self-start sm:self-auto">
          <span className="h-2 w-2 rounded-full bg-emerald-200" />
          Groceries
        </div>
      </div>

      {/* Two Clear Open Blocks */}
      <InfoBlock id="how-matching-works" title="Local first, AI strictly optional">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-7 pt-1">
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-emerald-700 dark:text-emerald-300">
              Always on · 100% Local
            </h3>
            <p className="text-base leading-[1.7] text-muted-foreground">
              Every purchase checks your merchant keywords first, and receipt photos are read locally inside your browser with built-in offline OCR.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-violet-700 dark:text-violet-300">
              Optional · Free Gemini AI
            </h3>
            <p className="text-base leading-[1.7] text-muted-foreground">
              Want sharper reading on messy receipts or unfamiliar shops? Paste your own free Google AI Studio key (<InfoInlineCode>{DEFAULT_AI_MODEL}</InfoInlineCode>) in Settings—it never leaves your browser.
            </p>
          </div>
        </div>
      </InfoBlock>

      {/* Live Tester CTA */}
      <InfoBlock
        id="live-tester"
        title="Test any notification live"
        subtitle="Paste a real bank message or shop name in Settings to preview the extracted amount, account, and category."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => onOpenSettings('ai')} className="gap-2">
            <Sparkles className="h-4 w-4" />
            Open Live Tester &amp; AI Key
          </Button>
          <Button
            variant="secondary"
            onClick={() => onOpenSettings('keywords')}
            className="gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            Edit Keywords
          </Button>
        </div>
      </InfoBlock>

      <InfoNextCard currentId="categorization-ai" onNavigate={onNavigate} />
    </article>
  );
}
