import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { useState, useMemo } from 'react';
import { Plus, X, Check, Settings2, FolderOpen, ArrowLeft, ChevronRight, ChevronDown } from 'lucide-react';
import type { Project } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useData } from '@/contexts/DataContext';
import {
  getCategoryMeta,
} from '@/lib/categories';
import { hexToRgb, mixColors } from '@/lib/oklab';
import { CategoryManagerDialog } from './CategoryManagerDialog';
import { ProjectPickerList } from './ProjectPickerList';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function compositeOver(fgHex: string, bgHex: string, alpha: number): string {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const r = Math.round(fr * alpha + br * (1 - alpha));
  const g = Math.round(fg * alpha + bg * (1 - alpha));
  const b = Math.round(fb * alpha + bb * (1 - alpha));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Darkens a category hue in Oklab toward primary ink (#16181D) until it
 * achieves >= 5.2:1 WCAG AA contrast against its tinted pill surface on
 * white, warm-stone, and triage-sunset rows.
 */
function getAccessibleCategoryInk(color: string): string {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#64748b';
  const pillAlpha = 0x18 / 255;
  const worstBg = compositeOver(normalized, '#F4F3EF', pillAlpha);
  const lightBg = compositeOver(normalized, '#FFFFFF', pillAlpha);

  for (const t of [0.55, 0.65, 0.75, 0.85, 0.92]) {
    const candidate = mixColors(normalized, '#16181D', t);
    if (contrastRatio(candidate, worstBg) >= 5.2 && contrastRatio(candidate, lightBg) >= 5.2) {
      return candidate;
    }
  }
  return '#16181D';
}

interface CategoryCellProps {
  category?: string;
  onSelect: (category: string | undefined) => void;
  existingCategories?: string[];
  disabled?: boolean;
  isMultiSelected?: boolean;
  selectedCount?: number;
  projectId?: string;
  estimateBudgetId?: string;
  description?: string;
  onLinkToProject?: (projectId: string, projectName: string, estimateBudgetId?: string) => void;
  allowProjectLink?: boolean;
  suppressToast?: boolean;
  triggerVariant?: 'badge' | 'field';
  placeholder?: string;
  compactIconOnly?: boolean;
  needsAttention?: boolean;
}

export function CategoryCell({
  category,
  onSelect,
  existingCategories = [],
  disabled = false,
  isMultiSelected = false,
  selectedCount,
  projectId,
  estimateBudgetId,
  description,
  onLinkToProject,
  allowProjectLink = true,
  suppressToast = false,
  triggerVariant = 'badge',
  placeholder = 'Select category...',
  compactIconOnly = false,
  needsAttention = false,
}: CategoryCellProps) {
  const { categories, projects, projectItems, addProject } = useData();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'category' | 'project'>('category');
  const [search, setSearch] = useState('');
  const [managerOpen, setManagerOpen] = useState(false);

  // Combine categories registered in context with existing and current
  const allCategories = useMemo(() => {
    const names = new Set<string>();
    categories.forEach(c => {
      if (c.name && c.name.trim()) names.add(c.name.trim());
    });
    existingCategories.forEach(c => {
      if (c && c.trim()) names.add(c.trim());
    });
    if (category && category.trim()) names.add(category.trim());
    return Array.from(names);
  }, [categories, existingCategories, category]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allCategories;
    return allCategories.filter(c => c.toLowerCase().includes(q));
  }, [allCategories, search]);

  const hasExactMatch = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCategories.some(c => c.toLowerCase() === q);
  }, [allCategories, search]);

  // Determine if a project is already mentioned on this transaction
  const mentionedProject = useMemo(() => {
    if (projectId) {
      const p = projects.find(proj => proj.id === projectId);
      if (p) return p;
    }
    if (description) {
      const p = projects.find(proj =>
        proj.name.trim().length > 1 &&
        description.toLowerCase().includes(proj.name.trim().toLowerCase())
      );
      if (p) return p;
    }
    return undefined;
  }, [projectId, description, projects]);

  const shouldToast = !suppressToast && !(isMultiSelected && Boolean(selectedCount && selectedCount > 1));

  const handleSelect = (cat: string) => {
    onSelect(cat);
    if (shouldToast) toast.success(`Category set to "${cat}"`);
    setOpen(false);
    setSearch('');
  };

  const handleSelectProject = (proj: Project, estimateId?: string) => {
    if (onLinkToProject) {
      onLinkToProject(proj.id, proj.name, estimateId);
    } else {
      onSelect(proj.name);
      const estDesc = estimateId ? projectItems.find(i => i.id === estimateId)?.description : undefined;
      if (shouldToast) {
        toast.success(estDesc ? `Linked to "${proj.name} › ${estDesc}"` : `Linked to project "${proj.name}"`);
      }
    }
    setOpen(false);
    setView('category');
    setSearch('');
  };

  const handleCreateProject = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newId = addProject({ name: trimmed });
    if (typeof newId === 'string' && newId) {
      if (onLinkToProject) {
        onLinkToProject(newId, trimmed, undefined);
      } else {
        onSelect(trimmed);
        if (shouldToast) toast.success(`Created and linked to project "${trimmed}"`);
      }
    }
    setOpen(false);
    setView('category');
    setSearch('');
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(undefined);
    if (shouldToast) toast.success('Category removed');
    setOpen(false);
    setSearch('');
  };

  const meta = useMemo(() => getCategoryMeta(category, categories, projects), [category, categories, projects]);
  const accessibleInk = useMemo(() => getAccessibleCategoryInk(meta.color), [meta.color]);

  if (disabled) {
    if (compactIconOnly) {
      return category ? (
        <span
          className="inline-flex items-center justify-center h-6 w-6 rounded-full shrink-0"
          style={{
            backgroundColor: `${meta.color}18`,
            color: accessibleInk,
          }}
          title={category}
        >
          <CategoryIcon icon={meta.icon} className="h-4 w-4 shrink-0" style={{ color: accessibleInk }} />
        </span>
      ) : (
        <span className="inline-flex h-5 w-5 shrink-0" aria-hidden="true" />
      );
    }
    return category ? (
      <span
        className="font-medium text-xs inline-flex items-center gap-1.5 py-0.5 px-2.5 rounded-full"
        style={{
          backgroundColor: `${meta.color}18`,
          color: accessibleInk,
        }}
      >
        <CategoryIcon icon={meta.icon} className="h-3 w-3 shrink-0" style={{ color: accessibleInk }} />
        <span>{category}</span>
      </span>
    ) : (
      <span className="text-xs text-muted-foreground/60">—</span>
    );
  }

  return (
    <>
      <Popover
        modal={triggerVariant === 'field'}
        open={open}
        onOpenChange={isOpen => {
          setOpen(isOpen);
          if (!isOpen) {
            setSearch('');
            setView('category');
          }
        }}
      >
        <PopoverTrigger asChild>
          {triggerVariant === 'field' ? (
            <button
              type="button"
              className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-transparent bg-muted/85 px-3.5 py-2 text-sm transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:border-border focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-ring/25 cursor-pointer"
              title="Click to assign or edit category"
            >
              {category ? (
                <span
                  className="inline-flex items-center gap-1.5 py-0.5 px-2.5 rounded-full font-medium text-xs max-w-[calc(100%-1.5rem)]"
                  style={{
                    backgroundColor: `${meta.color}18`,
                    color: accessibleInk,
                  }}
                >
                  <CategoryIcon
                    icon={meta.icon}
                    className="h-3 w-3 shrink-0"
                    style={{ color: accessibleInk }}
                  />
                  <span className="truncate">{category}</span>
                </span>
              ) : (
                <span className="text-muted-foreground truncate">{placeholder}</span>
              )}
              <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              className="inline-flex items-center rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring text-left"
              title={category ? `${category} — Click to assign or edit category` : 'Click to assign or edit category'}
              aria-label={category ? `Category: ${category}` : 'Assign category'}
            >
              {category ? (
                compactIconOnly ? (
                  <span
                    className="cursor-pointer hover:brightness-95 transition-all inline-flex items-center justify-center h-6 w-6 rounded-full group/cat shrink-0"
                    style={{
                      backgroundColor: `${meta.color}18`,
                      color: accessibleInk,
                    }}
                  >
                    <CategoryIcon
                      icon={meta.icon}
                      className="h-4 w-4 shrink-0"
                      style={{ color: accessibleInk }}
                    />
                  </span>
                ) : (
                  <span
                    className={cn(
                      "cursor-pointer hover:brightness-95 transition-all inline-flex items-center gap-1.5 py-0.5 px-2.5 rounded-full font-medium text-xs group/cat"
                    )}
                    style={{
                      backgroundColor: `${meta.color}18`,
                      color: accessibleInk,
                    }}
                  >
                    <CategoryIcon
                      icon={meta.icon}
                      className="h-3 w-3 shrink-0"
                      style={{ color: accessibleInk }}
                    />
                    <span className="truncate max-w-[120px]">{category}</span>
                  </span>
                )
              ) : compactIconOnly ? (
                <span
                  className={cn(
                    'inline-flex h-5 w-5 items-center justify-center rounded-full border border-dashed transition-colors shrink-0 select-none',
                    needsAttention
                      ? 'border-foreground/45 text-foreground/75 hover:border-foreground/70 hover:text-foreground hover:bg-white/90'
                      : 'border-foreground/35 text-foreground/60 hover:border-foreground/60 hover:text-foreground hover:bg-white/90',
                  )}
                >
                  <Plus className="h-3 w-3" />
                </span>
              ) : (
                <span
                  className={cn(
                    'text-xs rounded-full px-2 py-0.5 transition-colors inline-flex items-center gap-1 select-none',
                    needsAttention
                      ? 'text-foreground/70 hover:text-foreground hover:bg-black/5'
                      : 'text-muted-foreground hover:text-foreground hover:bg-white/90',
                  )}
                >
                  <Plus className="h-3 w-3 opacity-70" /> Category
                </span>
              )}
            </button>
          )}
        </PopoverTrigger>
        <PopoverContent className="w-72 p-2" align="start">
          {view === 'category' ? (
            <div className="space-y-2">
              {isMultiSelected && !!selectedCount && selectedCount > 1 && (
                <div className="px-2 py-1 bg-primary/10 rounded text-[11px] font-medium text-primary">
                  Applying to {selectedCount} selected items
                </div>
              )}
              <Input
                placeholder="Search or new category..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-8 text-xs"
                autoFocus
              />

              {category && (
                <button
                  type="button"
                  onClick={handleRemove}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 rounded cursor-pointer transition-colors font-medium text-left"
                >
                  <X className="h-3.5 w-3.5" />
                  Remove category
                </button>
              )}

              <div className="max-h-48 overflow-y-auto space-y-0.5">
                {search.trim() && !hasExactMatch && (
                  <button
                    type="button"
                    onClick={() => handleSelect(search.trim())}
                    className="w-full flex items-center justify-between px-2 py-1.5 text-xs text-primary hover:bg-primary/10 rounded cursor-pointer transition-colors font-medium text-left"
                  >
                    <span>+ Create "{search.trim()}"</span>
                  </button>
                )}

                {filteredCategories.map(cat => {
                  const isSelected = category === cat;
                  const catMeta = getCategoryMeta(cat, categories, projects);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleSelect(cat)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 text-xs rounded cursor-pointer transition-colors text-left ${
                        isSelected
                          ? 'bg-accent font-medium text-accent-foreground'
                          : 'hover:bg-muted text-foreground'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CategoryIcon
                          icon={catMeta.icon}
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: catMeta.color }}
                        />
                        <span className="truncate">{cat}</span>
                      </div>
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-1" />}
                    </button>
                  );
                })}

                {filteredCategories.length === 0 && !search.trim() && (
                  <p className="text-xs text-muted-foreground p-2 text-center">No categories found</p>
                )}
              </div>

              {/* Separator and Link to Project + Manage Categories Buttons */}
              <div className="pt-1 border-t border-border/60 space-y-0.5">
                {allowProjectLink && (mentionedProject ? (
                  <div className="flex items-center justify-between gap-1 w-full">
                    <button
                      type="button"
                      onClick={() => handleSelectProject(mentionedProject)}
                      className="flex-1 flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer transition-colors font-medium text-left truncate"
                      title={`Link category to ${mentionedProject.name}`}
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">Link to {mentionedProject.name}</span>
                    </button>
                    <button
                      type="button"
                      title="Choose a different project"
                      onClick={() => setView('project')}
                      className="px-1.5 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer transition-colors shrink-0"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setView('project')}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer transition-colors font-medium text-left"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span>Link to Project</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setManagerOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer transition-colors font-medium text-left"
                >
                  <Settings2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span>Manage categories...</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 pb-1 border-b border-border/60">
                <button
                  type="button"
                  onClick={() => setView('category')}
                  className="p-1 -ml-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer transition-colors"
                  title="Back to categories"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <span className="text-xs font-semibold text-foreground">Link to Project</span>
              </div>

              <ProjectPickerList
                projects={projects}
                projectItems={projectItems}
                selectedProjectId={projectId}
                selectedEstimateId={estimateBudgetId}
                selectedCategoryName={category}
                allowEstimates
                placeholder="Search or create project..."
                headerNotice={
                  isMultiSelected && Boolean(selectedCount && selectedCount > 1) ? (
                    <div className="px-2 py-1 bg-primary/10 rounded text-[11px] font-medium text-primary">
                      Applying to {selectedCount} selected items
                    </div>
                  ) : undefined
                }
                onSelectProject={(proj) => handleSelectProject(proj)}
                onSelectEstimate={(proj, est) => handleSelectProject(proj, est.id)}
                onCreateProject={handleCreateProject}
              />
            </div>
          )}
        </PopoverContent>
      </Popover>

      {/* Category Manager Dialog */}
      {managerOpen && <CategoryManagerDialog open={managerOpen} onOpenChange={setManagerOpen} />}
    </>
  );
}
