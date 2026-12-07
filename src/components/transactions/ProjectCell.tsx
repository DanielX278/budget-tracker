import { useState, useMemo } from 'react';
import { Plus, FolderOpen, ShieldAlert, ChevronDown } from 'lucide-react';
import type { Project, ProjectItem } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { ProjectPickerList } from './ProjectPickerList';
import { cn } from '@/lib/utils';

interface ProjectCellProps {
  projectId?: string;
  estimateBudgetId?: string;
  projects: Project[];
  projectItems?: ProjectItem[];
  onSelect: (projectId: string | undefined, estimateBudgetId?: string | undefined) => void;
  onCreateProject?: (name: string) => string | void;
  disabled?: boolean;
  isMultiSelected?: boolean;
  selectedCount?: number;
  triggerVariant?: 'badge' | 'field';
  allowEstimates?: boolean;
  placeholder?: string;
  suppressToast?: boolean;
  id?: string;
}

export function ProjectCell({
  projectId,
  estimateBudgetId,
  projects,
  projectItems = [],
  onSelect,
  onCreateProject,
  disabled = false,
  isMultiSelected = false,
  selectedCount,
  triggerVariant = 'badge',
  allowEstimates = true,
  placeholder = 'Select project...',
  suppressToast = false,
  id,
}: ProjectCellProps) {
  const [open, setOpen] = useState(false);

  const currentProject = useMemo(() => {
    if (!projectId) return undefined;
    return projects.find((p) => p.id === projectId);
  }, [projectId, projects]);

  const currentEstimate = useMemo(() => {
    if (!estimateBudgetId || !allowEstimates) return undefined;
    return projectItems.find((i) => i.id === estimateBudgetId && i.isEstimate);
  }, [estimateBudgetId, allowEstimates, projectItems]);

  const shouldToast = !suppressToast && !(isMultiSelected && Boolean(selectedCount && selectedCount > 1));

  const handleSelectProject = (proj: Project) => {
    onSelect(proj.id, undefined);
    if (shouldToast) toast.success(`Attached to project "${proj.name}"`);
    setOpen(false);
  };

  const handleSelectEstimate = (proj: Project, estimate: ProjectItem) => {
    onSelect(proj.id, estimate.id);
    if (shouldToast) toast.success(`Attached to "${proj.name} › ${estimate.description}"`);
    setOpen(false);
  };

  const handleRemove = () => {
    onSelect(undefined, undefined);
    if (shouldToast) toast.success('Project link removed');
    setOpen(false);
  };

  const handleCreate = (name: string) => {
    if (!onCreateProject) return;
    const newId = onCreateProject(name);
    if (typeof newId === 'string' && newId) {
      onSelect(newId, undefined);
      if (shouldToast) toast.success(`Created and attached to project "${name}"`);
    }
    setOpen(false);
  };

  if (disabled) {
    return currentProject ? (
      <Badge variant="secondary" className="opacity-70 font-normal text-xs inline-flex items-center gap-1.5">
        <FolderOpen className="h-3 w-3 text-muted-foreground" />
        <span>{currentProject.name}</span>
        {currentEstimate && (
          <>
            <span className="text-muted-foreground/60 text-[10px]">›</span>
            <span className={cn('font-medium', currentEstimate.isEmergency ? 'text-red-600 dark:text-red-400' : 'text-primary')}>
              {currentEstimate.description}
            </span>
          </>
        )}
      </Badge>
    ) : (
      <span className="text-xs text-muted-foreground/40">—</span>
    );
  }

  return (
    <Popover
      modal={triggerVariant === 'field'}
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverTrigger asChild>
        {triggerVariant === 'field' ? (
          <button
            id={id}
            type="button"
            className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer dark:bg-input/30"
            title="Click to assign or edit project/estimate"
          >
            {currentProject ? (
              <span className="inline-flex items-center gap-1.5 min-w-0 text-xs">
                <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="truncate font-medium text-foreground">{currentProject.name}</span>
                {currentEstimate && (
                  <>
                    <span className="text-muted-foreground/60">›</span>
                    <span
                      className={cn(
                        'truncate inline-flex items-center gap-1 font-medium',
                        currentEstimate.isEmergency ? 'text-red-600 dark:text-red-400' : 'text-primary',
                      )}
                    >
                      {currentEstimate.isEmergency && <ShieldAlert className="h-3 w-3 shrink-0" />}
                      {currentEstimate.description}
                    </span>
                  </>
                )}
              </span>
            ) : (
              <span className="text-muted-foreground truncate">{placeholder}</span>
            )}
            <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
          </button>
        ) : (
          <button
            id={id}
            type="button"
            className="inline-flex items-center rounded cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring text-left"
            title="Click to assign or edit project/estimate"
          >
            {currentProject ? (
              <Badge
                variant="secondary"
                className="cursor-pointer hover:bg-secondary/80 hover:ring-1 hover:ring-ring/30 transition-all inline-flex items-center gap-1.5 py-0.5 px-2 font-normal text-xs group"
              >
                <FolderOpen className="h-3 w-3 text-muted-foreground group-hover:text-foreground transition-colors" />
                <span className="max-w-[120px] truncate">{currentProject.name}</span>
                {currentEstimate && (
                  <>
                    <span className="text-muted-foreground/60 text-[10px]">›</span>
                    <span
                      className={cn(
                        'font-medium max-w-[100px] truncate inline-flex items-center gap-0.5',
                        currentEstimate.isEmergency ? 'text-red-600 dark:text-red-400' : 'text-primary',
                      )}
                    >
                      {currentEstimate.isEmergency && <ShieldAlert className="h-2.5 w-2.5 shrink-0" />}
                      {currentEstimate.description}
                    </span>
                  </>
                )}
              </Badge>
            ) : (
              <span className="text-xs text-muted-foreground/60 hover:text-foreground hover:bg-muted/50 rounded px-1.5 py-0.5 border border-dashed border-border/60 hover:border-border transition-colors inline-flex items-center gap-1 select-none">
                <Plus className="h-3 w-3 opacity-60" /> Project
              </span>
            )}
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <ProjectPickerList
          projects={projects}
          projectItems={projectItems}
          selectedProjectId={projectId}
          selectedEstimateId={estimateBudgetId}
          allowEstimates={allowEstimates}
          showRemove={Boolean(currentProject)}
          removeLabel={allowEstimates ? 'Remove project / estimate link' : 'Remove project link'}
          headerNotice={
            isMultiSelected && Boolean(selectedCount && selectedCount > 1) ? (
              <div className="px-2 py-1 bg-primary/10 rounded text-[11px] font-medium text-primary">
                Attaching {selectedCount} selected items
              </div>
            ) : undefined
          }
          onSelectProject={handleSelectProject}
          onSelectEstimate={allowEstimates ? handleSelectEstimate : undefined}
          onRemove={handleRemove}
          onCreateProject={onCreateProject ? handleCreate : undefined}
        />
      </PopoverContent>
    </Popover>
  );
}
