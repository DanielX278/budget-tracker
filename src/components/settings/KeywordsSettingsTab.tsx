import { useState, useMemo } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { CATEGORIES } from '@/lib/categorizer';
import { getCategoryMeta } from '@/lib/categories';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface KeywordsSettingsTabProps {
  keywordMap: Record<string, string>;
  onAddKeyword: (keyword: string, category: string) => void;
  onRemoveKeyword: (keyword: string) => void;
}

export function KeywordsSettingsTab({
  keywordMap,
  onAddKeyword,
  onRemoveKeyword,
}: KeywordsSettingsTabProps) {
  const { categories } = useData();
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

  return (
    <div className="space-y-6">
      {/* Intro + Search Bar */}
      <div className="space-y-4">
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          Match merchant names to categories instantly offline. Pick a category below to manage its rules, or search across all keywords.
        </p>

        <div className="relative">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search all keywords (e.g. uber, coop, netflix…)"
            aria-label="Search keywords"
            className="pl-10 pr-9 h-10 rounded-full bg-muted/50 border-transparent focus-visible:border-border focus-visible:bg-background text-[15px]"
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
      </div>

      {searchMatches !== null ? (
        /* Cross-Category Search Results */
        <div className="rounded-2xl bg-amber-500/[0.08] dark:bg-amber-400/[0.09] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">
              {searchMatches.length === 0
                ? `No keywords matching "${searchQuery.trim()}"`
                : `${searchMatches.length} matching ${searchMatches.length === 1 ? 'keyword' : 'keywords'}`}
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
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
                    className="inline-flex items-center gap-2 rounded-full bg-background pl-3.5 pr-2 py-1.5 text-sm font-medium text-foreground shadow-2xs"
                  >
                    <CategoryIcon name={cat} className="h-3.5 w-3.5 shrink-0" style={{ color: meta.color }} />
                    <span>{kw}</span>
                    <span className="text-xs text-muted-foreground">· {cat}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveKeyword(kw)}
                      aria-label={`Remove ${kw}`}
                      className="rounded-full p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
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
          {/* Category Pill Selector */}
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
                    'inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
                    selected
                      ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-amber-950 shadow-2xs'
                      : 'bg-muted/60 text-foreground/80 hover:bg-muted hover:text-foreground',
                  )}
                >
                  <CategoryIcon
                    name={cat}
                    className="h-4 w-4 shrink-0"
                    style={selected ? undefined : { color: meta.color }}
                  />
                  <span>{cat}</span>
                  <span
                    className={cn(
                      'text-xs tabular-nums',
                      selected ? 'opacity-80' : 'text-muted-foreground',
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Category Spacious Workspace */}
          <div className="rounded-2xl bg-amber-500/[0.09] dark:bg-amber-400/[0.09] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CategoryIcon
                  name={activeCategory}
                  className="h-5 w-5 shrink-0"
                  style={{ color: activeMeta.color }}
                />
                <h3 className="text-lg font-semibold text-foreground">{activeCategory}</h3>
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {activeKeywords.length} {activeKeywords.length === 1 ? 'keyword' : 'keywords'}
              </span>
            </div>

            {/* Add Keyword Input */}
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
                placeholder={`Add keyword for ${activeCategory} (e.g. merchant name)…`}
                className="h-10 bg-background text-[15px] flex-1"
              />
              <Button type="button" onClick={handleAdd} disabled={!newKeyword.trim()} className="h-10 gap-1.5 shrink-0">
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>

            {/* Keyword Pills */}
            {activeKeywords.length === 0 ? (
              <p className="text-[15px] text-muted-foreground py-2">
                No keywords yet for {activeCategory}. Type a merchant name above to add one.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 rounded-full bg-background pl-3.5 pr-2 py-1.5 text-sm font-medium text-foreground shadow-2xs"
                  >
                    <span>{kw}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveKeyword(kw)}
                      aria-label={`Remove ${kw}`}
                      className="rounded-full p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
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
    </div>
  );
}
