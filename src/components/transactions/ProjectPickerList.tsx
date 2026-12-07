import { useState, useMemo, type ReactNode } from 'react';
import { Check, FolderOpen, Tag, ShieldAlert, X } from 'lucide-react';
import type { Project, ProjectItem } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations } from '@/lib/estimate-utils';
import { cn } from '@/lib/utils';

export interface ProjectPickerListProps {
  projects: Project[];
  projectItems?: ProjectItem[];
  selectedProjectId?: string;
  selectedEstimateId?: string;
  selectedCategoryName?: string;
  allowEstimates?: boolean;
  showRemove?: boolean;
  removeLabel?: string;
  headerNotice?: ReactNode;
  placeholder?: string;
  onSelectProject: (project: Project) => void;
  onSelectEstimate?: (project: Project, estimate: ProjectItem) => void;
  onRemove?: () => void;
  onCreateProject?: (name: string) => void;
  autoFocus?: boolean;
}

export function ProjectPickerList({
  projects,
  projectItems = [],
  selectedProjectId,
  selectedEstimateId,
  selectedCategoryName,
  allowEstimates = true,
  showRemove = false,
  removeLabel = 'Remove project link',
  headerNotice,
  placeholder,
  onSelectProject,
  onSelectEstimate,
  onRemove,
  onCreateProject,
  autoFocus = true,
}: ProjectPickerListProps) {
  const [search, setSearch] = useState('');

  const activeProjects = useMemo(
    () => projects.filter((p) => !p.archived),
    [projects],
  );

  const projectEstimatesMap = useMemo(() => {
    const map = new Map<string, ProjectItem[]>();
    if (!allowEstimates) return map;
    for (const item of projectItems) {
      if (item.isEstimate) {
        const list = map.get(item.projectId) ?? [];
        list.push(item);
        map.set(item.projectId, list);
      }
    }
    // Keep Emergency estimate at the bottom of each project's estimate list
    for (const list of map.values()) {
      list.sort((a, b) => Number(Boolean(a.isEmergency)) - Number(Boolean(b.isEmergency)));
    }
    return map;
  }, [projectItems, allowEstimates]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeProjects;
    return activeProjects.filter((p) => {
      if (p.name.toLowerCase().includes(q)) return true;
      if (!allowEstimates) return false;
      const estimates = projectEstimatesMap.get(p.id) ?? [];
      return estimates.some((e) => e.description.toLowerCase().includes(q));
    });
  }, [activeProjects, search, allowEstimates, projectEstimatesMap]);

  const hasExactMatch = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProjects.some((p) => p.name.toLowerCase() === q);
  }, [activeProjects, search]);

  const resolvedPlaceholder =
    placeholder ?? (allowEstimates ? 'Search project or estimate...' : 'Search project...');

  return (
    <div className="space-y-2">
      {headerNotice}

      <Input
        placeholder={resolvedPlaceholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="h-8 text-xs"
        autoFocus={autoFocus}
      />

      {showRemove && onRemove && (
        <button
          type="button"
          onClick={() => {
            onRemove();
            setSearch('');
          }}
          className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 rounded-md cursor-pointer transition-colors font-medium text-left"
        >
          <X className="h-3.5 w-3.5 shrink-0" />
          <span>{removeLabel}</span>
        </button>
      )}

      <div className="max-h-60 overflow-y-auto divide-y divide-border/50">
        {search.trim() && !hasExactMatch && onCreateProject && (
          <div className="pb-1">
            <button
              type="button"
              onClick={() => {
                onCreateProject(search.trim());
                setSearch('');
              }}
              className="w-full flex items-center justify-between px-2 py-1.5 text-xs text-primary hover:bg-primary/10 rounded-md cursor-pointer transition-colors font-medium text-left"
            >
              <span>+ Create project &ldquo;{search.trim()}&rdquo;</span>
            </button>
          </div>
        )}

        {filteredProjects.map((proj) => {
          const estimates = allowEstimates ? (projectEstimatesMap.get(proj.id) ?? []) : [];
          const isProjectRootSelected =
            (selectedProjectId === proj.id && !selectedEstimateId) ||
            Boolean(selectedCategoryName && selectedCategoryName === proj.name && !selectedEstimateId);

          return (
            <div key={proj.id} className="py-1 first:pt-0 last:pb-0 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  onSelectProject(proj);
                  setSearch('');
                }}
                className={cn(
                  'w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-md cursor-pointer transition-colors text-left',
                  isProjectRootSelected
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'hover:bg-muted text-foreground',
                )}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate font-medium">{proj.name}</span>
                </div>
                {isProjectRootSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-1" />}
              </button>

              {estimates.length > 0 && onSelectEstimate && (
                <div className="pl-2.5 ml-2.5 space-y-0.5 border-l border-border/70">
                  {estimates.map((est) => {
                    const isEstimateSelected =
                      selectedProjectId === proj.id && selectedEstimateId === est.id;
                    const calc = getEstimateBudgetCalculations(est, projectItems);

                    return (
                      <button
                        key={est.id}
                        type="button"
                        onClick={() => {
                          onSelectEstimate(proj, est);
                          setSearch('');
                        }}
                        className={cn(
                          'w-full flex items-center justify-between px-2 py-1 text-xs rounded-md cursor-pointer transition-colors text-left',
                          isEstimateSelected
                            ? est.isEmergency
                              ? 'bg-red-100/80 dark:bg-red-950/60 font-medium text-red-700 dark:text-red-300'
                              : 'bg-primary/15 font-medium text-primary'
                            : est.isEmergency
                              ? 'hover:bg-red-50/80 dark:hover:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'hover:bg-muted/80 text-foreground',
                          est.closed && 'opacity-60',
                        )}
                      >
                        <div className="flex items-center gap-1.5 truncate min-w-0">
                          {est.isEmergency ? (
                            <ShieldAlert className="h-3 w-3 text-red-600 dark:text-red-400 shrink-0" />
                          ) : (
                            <Tag className="h-3 w-3 text-muted-foreground shrink-0" />
                          )}
                          <span className="truncate">{est.description}</span>
                          {est.closed && (
                            <span className="text-[9px] uppercase tracking-wider px-1 rounded bg-muted text-muted-foreground shrink-0">
                              Closed
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0 ml-1.5">
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {formatCurrency(calc.subItemsSum, est.currency)} / {formatCurrency(est.amount, est.currency)}
                          </span>
                          {isEstimateSelected && <Check className="h-3 w-3 text-primary shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {filteredProjects.length === 0 && !search.trim() && (
          <p className="text-xs text-muted-foreground p-2 text-center">No projects available</p>
        )}
      </div>
    </div>
  );
}
