import { useState, useMemo } from 'react';
import { Plus, FolderOpen, ShieldAlert, ChevronDown } from 'lucide-react';
import type { Project, ProjectItem } from '@/lib/types';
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
  triggerVariant?: 'badge' | 'field' | 'inline' | 'soft';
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

  if (triggerVariant === 'inline' && !currentProject) {
    return null;
  }

  if (disabled) {
    if (triggerVariant === 'inline' && currentProject) {
      return (
        <span className="truncate text-xs text-muted-foreground">
          {currentProject.name}
          {currentEstimate ? ` › ${currentEstimate.description}` : ''}
        </span>
      );
    }
    if (triggerVariant === 'soft') {
      if (!currentProject) return null;
      const fullLabel = currentEstimate
        ? `${currentProject.name} › ${currentEstimate.description}`
        : currentProject.name;
      return (
        <span
          title={fullLabel}
          className="inline-flex items-center gap-1 min-w-0 max-w-full text-[13px] font-medium text-muted-foreground"
        >
          <span className="truncate min-w-0">{currentProject.name}</span>
          {currentEstimate && (
            <>
              <span className="opacity-55 shrink-0">›</span>
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 min-w-0 max-w-[45%] shrink',
                  currentEstimate.isEmergency ? 'text-rose-700' : 'text-foreground/75',
                )}
              >
                {currentEstimate.isEmergency && <ShieldAlert className="h-3 w-3 shrink-0" />}
                <span className="truncate">{currentEstimate.description}</span>
              </span>
            </>
          )}
        </span>
      );
    }
    return currentProject ? (
      <span className="rounded-full bg-violet-50/95 text-violet-900 inline-flex items-center gap-1.5 py-0.5 px-2.5 font-medium text-xs">
        <FolderOpen className="h-3 w-3 text-violet-700 shrink-0" />
        <span className="max-w-[120px] truncate">{currentProject.name}</span>
        {currentEstimate && (
          <>
            <span className="text-violet-700/60 text-[11px]">›</span>
            <span
              className={cn(
                'font-semibold max-w-[100px] truncate inline-flex items-center gap-0.5',
                currentEstimate.isEmergency ? 'text-rose-700' : 'text-violet-800',
              )}
            >
              {currentEstimate.isEmergency && <ShieldAlert className="h-3 w-3 shrink-0" />}
              {currentEstimate.description}
            </span>
          </>
        )}
      </span>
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
        {triggerVariant === 'soft' ? (
          <button
            id={id}
            type="button"
            className="inline-flex items-center min-w-0 max-w-full rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring text-left"
            title={
              currentProject
                ? `Project: ${currentProject.name}${currentEstimate ? ` › ${currentEstimate.description}` : ''} (click to change)`
                : 'Click to assign project'
            }
          >
            {currentProject ? (
              <span className="inline-flex items-center gap-1 min-w-0 max-w-full rounded-full px-2 py-0.5 text-[13px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors">
                <span className="truncate min-w-0">{currentProject.name}</span>
                {currentEstimate && (
                  <>
                    <span className="opacity-55 shrink-0">›</span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 min-w-0 max-w-[45%] shrink',
                        currentEstimate.isEmergency ? 'text-rose-700' : 'text-foreground/75',
                      )}
                    >
                      {currentEstimate.isEmergency && <ShieldAlert className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{currentEstimate.description}</span>
                    </span>
                  </>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[13px] font-normal text-muted-foreground/75 hover:text-foreground hover:bg-muted/80 transition-colors select-none whitespace-nowrap">
                Project
              </span>
            )}
          </button>
        ) : triggerVariant === 'inline' && currentProject ? (
          <button
            id={id}
            type="button"
            className="inline-flex items-center min-w-0 max-w-full text-xs font-normal text-muted-foreground hover:text-foreground hover:underline underline-offset-2 focus-visible:outline-none focus-visible:text-foreground focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer transition-colors text-left"
            title="Click to change project"
          >
            <span className="truncate">
              {currentProject.name}
              {currentEstimate ? ` › ${currentEstimate.description}` : ''}
            </span>
          </button>
        ) : triggerVariant === 'field' ? (
          <button
            id={id}
            type="button"
            className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-transparent bg-muted/85 px-3.5 py-2 text-sm transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:border-border focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-ring/25 cursor-pointer"
            title="Click to assign or edit project/estimate"
          >
            {currentProject ? (
              <span className="inline-flex items-center gap-1.5 min-w-0 text-xs">
                <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="truncate font-medium text-foreground">{currentProject.name}</span>
                {currentEstimate && (
                  <>
                    <span className="text-muted-foreground">›</span>
                    <span
                      className={cn(
                        'truncate inline-flex items-center gap-1 font-semibold',
                        currentEstimate.isEmergency ? 'text-rose-700' : 'text-sky-800',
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
            className="inline-flex items-center rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring text-left"
            title="Click to assign or edit project/estimate"
          >
            {currentProject ? (
              <span className="cursor-pointer rounded-full bg-violet-50/95 hover:bg-violet-100/80 text-violet-900 transition-colors inline-flex items-center gap-1.5 py-0.5 px-2.5 font-medium text-xs">
                <FolderOpen className="h-3 w-3 text-violet-700 shrink-0" />
                <span className="max-w-[120px] truncate">{currentProject.name}</span>
                {currentEstimate && (
                  <>
                    <span className="text-violet-700/60 text-[11px]">›</span>
                    <span
                      className={cn(
                        'font-semibold max-w-[100px] truncate inline-flex items-center gap-0.5',
                        currentEstimate.isEmergency ? 'text-rose-700' : 'text-violet-800',
                      )}
                    >
                      {currentEstimate.isEmergency && <ShieldAlert className="h-3 w-3 shrink-0" />}
                      {currentEstimate.description}
                    </span>
                  </>
                )}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground hover:text-foreground hover:bg-white/90 rounded-full px-2 py-0.5 transition-colors inline-flex items-center gap-1 select-none">
                <Plus className="h-3 w-3 opacity-70" /> Project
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
