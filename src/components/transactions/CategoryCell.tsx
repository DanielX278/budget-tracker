import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { useState, useMemo } from 'react';
import { Plus, X, Check, Settings2, FolderOpen, ArrowLeft, ChevronRight, ChevronDown } from 'lucide-react';
import type { Project } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useData } from '@/contexts/DataContext';
import {
  getCategoryMeta,
  getCategoryBadgeStyles,
} from '@/lib/categories';
import { CategoryManagerDialog } from './CategoryManagerDialog';
import { ProjectPickerList } from './ProjectPickerList';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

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
  const badgeStyles = useMemo(() => getCategoryBadgeStyles(meta.color), [meta.color]);

  if (disabled) {
    return category ? (
      <Badge
        variant="outline"
        className="opacity-70 font-normal text-xs inline-flex items-center gap-1.5 py-0.5 px-2 bg-transparent"
        style={{
          borderColor: badgeStyles.borderColor,
        }}
      >
        <CategoryIcon icon={meta.icon} className="h-3 w-3 shrink-0" style={{ color: badgeStyles.iconColor }} />
        <span style={{ color: badgeStyles.iconColor }}>{category}</span>
      </Badge>
    ) : (
      <span className="text-xs text-muted-foreground/40">—</span>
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
              className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer dark:bg-input/30"
              title="Click to assign or edit category"
            >
              {category ? (
                <Badge
                  variant="outline"
                  className="bg-transparent inline-flex items-center gap-1.5 py-0.5 px-2 font-normal text-xs max-w-[calc(100%-1.5rem)]"
                  style={{
                    borderColor: badgeStyles.borderColor,
                  }}
                >
                  <CategoryIcon
                    icon={meta.icon}
                    className="h-3 w-3 shrink-0"
                    style={{ color: badgeStyles.iconColor }}
                  />
                  <span className="truncate" style={{ color: badgeStyles.iconColor }}>{category}</span>
                </Badge>
              ) : (
                <span className="text-muted-foreground truncate">{placeholder}</span>
              )}
              <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              className="inline-flex items-center rounded cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring text-left"
              title="Click to assign or edit category"
            >
              {category ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "cursor-pointer bg-transparent hover:bg-muted/40 transition-all inline-flex items-center gap-1.5 py-0.5 px-2 font-normal text-xs group"
                  )}
                  style={{
                    borderColor: badgeStyles.borderColor,
                  }}
                >
                  <CategoryIcon
                    icon={meta.icon}
                    className="h-3 w-3 shrink-0 group-hover:scale-110 transition-transform"
                    style={{ color: badgeStyles.iconColor }}
                  />
                  <span style={{ color: badgeStyles.iconColor }}>{category}</span>
                </Badge>
              ) : (
                <span className="text-xs text-muted-foreground/60 hover:text-foreground hover:bg-muted/50 rounded px-1.5 py-0.5 border border-dashed border-border/60 hover:border-border transition-colors inline-flex items-center gap-1 select-none">
                  <Plus className="h-3 w-3 opacity-60" /> Category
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
