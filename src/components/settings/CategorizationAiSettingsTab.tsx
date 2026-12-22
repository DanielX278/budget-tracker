import { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { CATEGORIES } from '@/lib/categorizer';
import { getCategoryMeta } from '@/lib/categories';
import type { ReviewRulesConfig } from '@/lib/review-reasons';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

interface CategorizationAiSettingsTabProps {
  keywordMap: Record<string, string>;
  onAddKeyword: (keyword: string, category: string) => void;
  onRemoveKeyword: (keyword: string) => void;
  onSaved: () => void;
}

const REVIEW_RULE_ITEMS: ReadonlyArray<{
  key: keyof ReviewRulesConfig;
  label: string;
  description: string;
}> = [
  {
    key: 'siriCaptures',
    label: 'Siri voice captures',
    description: 'Pause voice notes so you can make sure the amount was heard correctly.',
  },
  {
    key: 'dueRecurringAndPlanned',
    label: 'Due recurring & planned bills',
    description: 'Ask whether an overdue bill was actually paid, changed, or skipped.',
  },
  {
    key: 'potentialMatches',
    label: 'Possible duplicates or matches',
    description: 'Check with you before combining a new import with an upcoming bill or recurring expense.',
  },
  {
    key: 'uncertainProjects',
    label: 'Uncertain project assignment',
    description: 'Ask which project an expense belongs to whenever the app isn\'t sure.',
  },
  {
    key: 'missingAccount',
    label: 'Missing account',
    description: 'Highlight imported items when it isn\'t clear which card or bank account was used.',
  },
  {
    key: 'missingCategory',
    label: 'Missing category',
    description: 'Highlight items without a category yet. Turn off to approve them automatically.',
  },
  {
    key: 'otherAutomatedImports',
    label: 'All other automatic imports',
    description: 'Review every Apple Pay, email, and receipt capture even when all details were found.',
  },
];

export function CategorizationAiSettingsTab({
  keywordMap,
  onAddKeyword,
  onRemoveKeyword,
  onSaved,
}: CategorizationAiSettingsTabProps) {
  const {
    categories,
    projectCategoriesEnabled,
    setProjectCategoriesEnabled,
    reviewRules,
    setReviewRules,
  } = useData();

  const categoryNames = useMemo(
    () => (categories.length > 0 ? categories.map((c) => c.name) : CATEGORIES),
    [categories],
  );

  const [selectedCategory, setSelectedCategory] = useState<string>(() => categoryNames[0] ?? 'Groceries');
  const [searchQuery, setSearchQuery] = useState('');
  const [newKeyword, setNewKeyword] = useState('');

  const activeCategory = categoryNames.includes(selectedCategory)
    ? selectedCategory
    : (categoryNames[0] ?? 'Groceries');

  const keywordsByCategory = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const cat of categoryNames) {
      map.set(cat, []);
    }
    for (const [kw, cat] of Object.entries(keywordMap)) {
      const matchedName = categoryNames.find((c) => c.toLowerCase() === cat.toLowerCase()) ?? cat;
      const list = map.get(matchedName) ?? [];
      list.push(kw);
      map.set(matchedName, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.localeCompare(b));
    }
    return map;
  }, [keywordMap, categoryNames]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!normalizedSearch) return null;
    return Object.entries(keywordMap)
      .filter(
        ([kw, cat]) =>
          kw.toLowerCase().includes(normalizedSearch) ||
          cat.toLowerCase().includes(normalizedSearch),
      )
      .sort(([a], [b]) => a.localeCompare(b));
  }, [keywordMap, normalizedSearch]);

  const activeKeywords = keywordsByCategory.get(activeCategory) ?? [];
  const activeMeta = getCategoryMeta(activeCategory, categories);

  const handleAdd = () => {
    const clean = newKeyword.trim().toLowerCase();
    if (!clean) return;
    if (keywordMap[clean]) {
      toast.error(`"${clean}" is already assigned to ${keywordMap[clean]}`);
      return;
    }
    onAddKeyword(clean, activeCategory);
    setNewKeyword('');
  };

  const toggleReviewRule = (key: keyof ReviewRulesConfig, next: boolean) => {
    setReviewRules({ ...reviewRules, [key]: next });
    onSaved();
  };

  return (
    <div className="space-y-8">
      {/* 1. Merchant Keywords */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Merchant keywords
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Automatically assign a category whenever a transaction mentions one of these words — works completely offline.
          </p>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search keywords (e.g. uber, coop, netflix…)"
            aria-label="Search keywords"
            className="pl-10 pr-9 h-10 rounded-full bg-[#F4F3EF] border-0 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-ring text-[15px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {searchMatches !== null ? (
          <div className="rounded-3xl bg-[#FEF5E4] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground tabular-nums">
                {searchMatches.length === 0
                  ? `No keywords matching "${searchQuery.trim()}"`
                  : `${searchMatches.length} matching ${searchMatches.length === 1 ? 'keyword' : 'keywords'}`}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-sm font-medium text-amber-800 hover:underline underline-offset-4 cursor-pointer"
              >
                Clear
              </button>
            </div>

            {searchMatches.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {searchMatches.map(([kw, cat]) => {
                  const meta = getCategoryMeta(cat, categories);
                  return (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-2 rounded-full bg-white pl-3.5 pr-2 py-1.5 text-sm font-medium text-foreground"
                    >
                      <CategoryIcon name={cat} className="h-3.5 w-3.5 shrink-0" style={{ color: meta.color }} />
                      <span>{kw}</span>
                      <span className="text-xs text-muted-foreground">· {cat}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveKeyword(kw)}
                        aria-label={`Remove ${kw}`}
                        className="rounded-full p-0.5 text-muted-foreground hover:text-rose-800 hover:bg-[#FFEBEF] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categories">
              {categoryNames.map((cat) => {
                const count = (keywordsByCategory.get(cat) ?? []).length;
                const meta = getCategoryMeta(cat, categories);
                const selected = cat === activeCategory;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer',
                      selected
                        ? 'bg-amber-700 text-white'
                        : 'bg-[#F4F3EF] text-foreground/80 hover:bg-[#ECEAE4] hover:text-foreground',
                    )}
                  >
                    <CategoryIcon
                      name={cat}
                      className="h-3.5 w-3.5 shrink-0"
                      style={selected ? undefined : { color: meta.color }}
                    />
                    <span>{cat}</span>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        selected ? 'text-white/85' : 'text-muted-foreground',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-3xl bg-[#FEF5E4] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CategoryIcon
                    name={activeCategory}
                    className="h-4 w-4 shrink-0"
                    style={{ color: activeMeta.color }}
                  />
                  <h4 className="text-base font-semibold text-foreground">{activeCategory}</h4>
                </div>
                <span className="text-xs font-medium text-foreground/75 tabular-nums">
                  {activeKeywords.length} {activeKeywords.length === 1 ? 'keyword' : 'keywords'}
                </span>
              </div>

              <div className="flex gap-2">
                <Input
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAdd();
                    }
                  }}
                  placeholder={`Add a store or word for ${activeCategory}…`}
                  className="h-10 bg-white border-0 rounded-xl text-[15px] flex-1"
                />
                <Button
                  type="button"
                  onClick={handleAdd}
                  disabled={!newKeyword.trim()}
                  className="h-10 rounded-full px-4 gap-1.5 shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>

              {activeKeywords.length === 0 ? (
                <p className="text-sm text-foreground/75 py-1">
                  No keywords for {activeCategory} yet. Add a store name above to get started.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white pl-3.5 pr-2 py-1.5 text-sm font-medium text-foreground"
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveKeyword(kw)}
                        aria-label={`Remove ${kw}`}
                        className="rounded-full p-0.5 text-muted-foreground hover:text-rose-800 hover:bg-[#FFEBEF] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* 2. Review & Import Rules */}
      <section className="space-y-4 pt-6 border-t border-border/45">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Review &amp; import rules
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Decide which imported items wait for your approval before counting toward your balance.
          </p>
        </div>

        <div className="rounded-3xl bg-[#F4F3EF] p-5 flex items-start justify-between gap-4">
          <div className="space-y-0.5 max-w-xl">
            <Label
              htmlFor="settings-project-categories"
              className="text-sm font-semibold text-foreground cursor-pointer"
            >
              Categories on project estimates
            </Label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Let you assign a category to each planned item inside a project for cleaner Analytics breakdowns and better automatic matching.
            </p>
          </div>
          <Switch
            id="settings-project-categories"
            size="default"
            checked={projectCategoriesEnabled}
            onCheckedChange={(next) => {
              setProjectCategoriesEnabled(next);
              toast.success(next ? 'Project categories enabled' : 'Project categories hidden');
              onSaved();
            }}
            className="mt-0.5 shrink-0"
          />
        </div>

        <div className="space-y-2.5">
          <p className="text-sm font-semibold text-foreground">Ask me to review</p>
          <div className="rounded-3xl bg-[#F4F3EF] p-4 sm:p-5 divide-y divide-border/55">
            {REVIEW_RULE_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <Label
                    htmlFor={`settings-review-${item.key}`}
                    className="text-sm font-medium text-foreground cursor-pointer"
                  >
                    {item.label}
                  </Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
                <Switch
                  id={`settings-review-${item.key}`}
                  size="default"
                  checked={reviewRules[item.key]}
                  onCheckedChange={(next) => toggleReviewRule(item.key, next)}
                  className="mt-0.5 shrink-0"
                />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
