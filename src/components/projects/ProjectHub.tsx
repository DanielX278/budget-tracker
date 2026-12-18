import { useState } from 'react';
import {
  Plus,
  Calculator,
  Download,
  Loader2,
  Lock,
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
  Archive,
  ArchiveRestore,
} from 'lucide-react';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { cn } from '@/lib/utils';
import {
  computeProjectStats,
  previewToggleProjectForecast,
} from '@/lib/project-cash-preview';
import { useCashPreviewActions } from '@/contexts/CashPreviewContext';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { EmptyProjectsArt } from '@/components/ui/SpotIllustrations';
import { CashSummary } from '@/components/CashSummary';
import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';

interface ProjectHubProps {
  activeProjects: Project[];
  wishlistProjects: Project[];
  archivedProjects: Project[];
  projectItems: ProjectItem[];
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
  quickCalcHasContent: boolean;
  onOpenQuickCalc: () => void;
  onOpenProject: (projectId: string) => void;
  onAddProject: () => void;
  onAddWishlist: () => void;
  onEditProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onToggleArchive: (project: Project) => void;
  onToggleProjectForecast: (project: Project) => void;
  isSyncingTodoist: boolean;
  onSyncTodoist: () => void;
}

export function ProjectHub({
  activeProjects,
  wishlistProjects,
  archivedProjects,
  projectItems,
  transactions,
  recurringTransactions,
  baseCurrency,
  horizonDateStr,
  quickCalcHasContent,
  onOpenQuickCalc,
  onOpenProject,
  onAddProject,
  onAddWishlist,
  onEditProject,
  onDeleteProject,
  onToggleArchive,
  onToggleProjectForecast,
  isSyncingTodoist,
  onSyncTodoist,
}: ProjectHubProps) {
  const { setPreview, clearPreview, triggerPulse } = useCashPreviewActions();
  const [archivedExpanded, setArchivedExpanded] = useState(false);

  const renderCard = (project: Project, variant: 'project' | 'wishlist' | 'archived') => {
    const stats = computeProjectStats({
      project,
      projectItems,
      transactions,
      recurringTransactions,
      baseCurrency,
    });
    const inForecast = !project.ignored;
    const isLocked = project.budgetBaseline != null;
    const baselineInBase = isLocked
      ? convertCurrency(
          project.budgetBaseline!,
          project.budgetBaselineCurrency || baseCurrency,
          baseCurrency,
        )
      : undefined;
    const baselineDelta = baselineInBase != null ? stats.effectiveTotal - baselineInBase : 0;
    const hasMeaningfulDelta = baselineInBase != null && Math.abs(baselineDelta) >= 0.01;
    const baselineDeltaPct =
      baselineInBase != null && baselineInBase > 0
        ? Math.round((Math.abs(baselineDelta) / baselineInBase) * 100)
        : null;
    const isOverPlan = Boolean(isLocked && baselineInBase != null && baselineDelta >= 0.01);
    const isSettled = !isOverPlan && Math.abs(stats.unpaid) < 0.005 && Math.abs(stats.paid) >= 0.005;
    const paidIsNetInflow = stats.paid < -0.005;
    const plannedIsNetInflow = stats.unpaid < -0.005;
    const canArchive = Math.abs(stats.unpaid) < 0.005;

    const handleForecastHover = () => {
      const delta = previewToggleProjectForecast({
        project,
        projectItems,
        transactions,
        recurringTransactions,
        baseCurrency,
        horizonDateStr,
      });
      setPreview(delta);
    };

    const handleForecastToggle = () => {
      const delta = previewToggleProjectForecast({
        project,
        projectItems,
        transactions,
        recurringTransactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleProjectForecast(project);
      triggerPulse(delta);
    };

    const surfaceClass =
      variant === 'archived'
        ? 'bg-card/65 hover:bg-card'
        : !inForecast
          ? variant === 'wishlist'
            ? 'bg-violet-50/40 opacity-60 hover:opacity-85'
            : 'bg-card/55 opacity-60 hover:opacity-85'
          : variant === 'wishlist'
            ? 'bg-violet-50/80 hover:bg-violet-100/65'
            : 'bg-card hover:bg-accent/70';

    return (
      <article
        key={project.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenProject(project.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenProject(project.id);
          }
        }}
        className={cn(
          'group relative rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-150',
          surfaceClass,
        )}
      >
        {/* Top row: Title + Forecast Switch */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 min-w-0">
                <h3
                  className={cn(
                    'text-[17px] font-semibold tracking-[-0.015em] leading-snug py-0.5 truncate',
                    !inForecast || variant === 'archived'
                      ? 'text-foreground/75'
                      : 'text-foreground',
                  )}
                >
                  {project.name}
                </h3>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-muted-foreground/60 transition-colors duration-150 group-hover:text-foreground"
                />
              </div>
            </div>

            {/* Live Forecast Switch — only shown when project has planned future activity (or is currently excluded) */}
            {variant !== 'archived' && (!inForecast || Math.abs(stats.unpaid) >= 0.005 || Math.abs(stats.paid) < 0.005) && (
              <div
                className="shrink-0 flex items-center gap-1.5 pt-0.5"
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={handleForecastHover}
                onMouseLeave={clearPreview}
                onFocus={handleForecastHover}
                onBlur={clearPreview}
              >
                <Switch
                  size="sm"
                  checked={inForecast}
                  onCheckedChange={handleForecastToggle}
                  aria-label={
                    inForecast
                      ? `Remove ${project.name} from forecast`
                      : `Include ${project.name} in forecast`
                  }
                  title={
                    inForecast
                      ? 'Counted in forecast — switch off to pause'
                      : 'Excluded from projection — switch on to include in Projected Cash'
                  }
                />
              </div>
            )}
          </div>
        </div>

        {/* Paid / Earned vs Planned to spend / come in */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3 tabular-nums">
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground/70">
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    !inForecast
                      ? 'bg-foreground/35'
                      : isOverPlan
                        ? 'bg-rose-600'
                        : isSettled || paidIsNetInflow
                          ? 'bg-emerald-600'
                          : 'bg-sky-600',
                  )}
                />
                {paidIsNetInflow ? 'Earned' : 'Paid'}
              </span>
              <p
                className={cn(
                  'text-[15px] font-semibold',
                  paidIsNetInflow ? 'text-emerald-700' : 'text-foreground',
                )}
              >
                {paidIsNetInflow
                  ? `+ ${formatCurrency(Math.abs(stats.paid), baseCurrency)}`
                  : formatCurrency(Math.max(0, stats.paid), baseCurrency)}
              </p>
            </div>

            {!isSettled && (
              <div className="space-y-0.5 text-right">
                <span className="inline-flex items-center justify-end gap-1.5 text-[11px] font-medium text-foreground/70">
                  <span>{plannedIsNetInflow ? 'Planned to come in' : 'Planned to pay'}</span>
                </span>
                <p
                  className={cn(
                    'text-[15px] font-semibold',
                    !inForecast
                      ? 'text-foreground/60'
                      : plannedIsNetInflow
                        ? 'text-emerald-700'
                        : 'text-foreground',
                  )}
                >
                  {plannedIsNetInflow
                    ? `+ ${formatCurrency(Math.abs(stats.unpaid), baseCurrency)}`
                    : formatCurrency(Math.max(0, stats.unpaid), baseCurrency)}
                </p>
              </div>
            )}
          </div>

          {/* Quiet hover footer row — uniform min-h so dividers & Paid/Planned align across locked & unlocked cards */}
          <div className="flex items-center justify-between gap-2 pt-2 min-h-[42px] border-t border-black/[0.045] text-xs text-foreground/65">
            {isSettled && !(isLocked && baselineInBase != null) ? (
              <span className="font-medium text-emerald-800">
                Project fully settled
              </span>
            ) : (
              <div className="flex items-center gap-2 min-w-0 tabular-nums">
                {isLocked && baselineInBase != null && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold shrink-0 whitespace-nowrap',
                      !hasMeaningfulDelta
                        ? 'bg-white/75 text-foreground/75'
                        : baselineDelta > 0
                          ? 'bg-rose-100/90 text-rose-800'
                          : 'bg-emerald-100/90 text-emerald-800',
                    )}
                  >
                    <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span>
                      {!hasMeaningfulDelta
                        ? 'On target'
                        : baselineDeltaPct && baselineDeltaPct > 0
                          ? `${baselineDelta > 0 ? '+' : '−'}${baselineDeltaPct}%`
                          : `${baselineDelta > 0 ? '+' : '−'} ${formatCurrency(Math.abs(baselineDelta), baseCurrency)}`}
                    </span>
                  </span>
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="truncate">
                    {stats.effectiveTotal < -0.005 ? (
                      <>Net gain + {formatCurrency(Math.abs(stats.effectiveTotal), baseCurrency)}</>
                    ) : (
                      <>Total {formatCurrency(Math.max(0, stats.effectiveTotal), baseCurrency)}</>
                    )}
                  </div>
                  {isLocked && baselineInBase != null && (
                    <div className="truncate">
                      Target {formatCurrency(Math.max(0, baselineInBase), baseCurrency)}
                    </div>
                  )}
                </div>
              </div>
            )}
            <div
              className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity"
              onClick={(e) => e.stopPropagation()}
            >
              {variant !== 'archived' && canArchive && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onToggleArchive(project)}
                  title="Archive"
                  aria-label={`Archive ${project.name}`}
                >
                  <Archive className="h-3.5 w-3.5" />
                </Button>
              )}
              {variant === 'archived' && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onToggleArchive(project)}
                  title="Restore"
                  aria-label={`Restore ${project.name}`}
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => onEditProject(project)}
                title="Edit"
                aria-label={`Edit ${project.name}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => onDeleteProject(project)}
                title="Delete"
                aria-label={`Delete ${project.name}`}
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-10">
      {/* Header + Active Projects */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CashSummary variant="pill" hideBaselineNet />
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenQuickCalc}
              title="Open quick calculation scratchpad"
            >
              <Calculator className="h-4 w-4" />
              <span>Quick Calc</span>
              {quickCalcHasContent && (
                <span
                  className="ml-0.5 h-1.5 w-1.5 rounded-full bg-sky-600"
                  aria-label="Active scratchpad in memory"
                />
              )}
            </Button>
            <Button size="sm" onClick={onAddProject}>
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] leading-[1.1] text-foreground">
            Projects
          </h1>
          <p className="text-sm text-muted-foreground">
            Paid affects Today. Planned affects Future.
          </p>
        </div>

        {activeProjects.length === 0 ? (
          <div className="rounded-3xl bg-card px-6 py-12 text-center flex flex-col items-center gap-3">
            <EmptyProjectsArt className="h-24 w-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">No active projects</p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Group planned trips, upgrades, or multi-step spending and see what is already paid versus left for the future.
              </p>
            </div>
            <Button size="sm" className="mt-1" onClick={onAddProject}>
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeProjects.map((p) => renderCard(p, 'project'))}
          </div>
        )}
      </section>

      {/* Wishlists Shelf */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight text-foreground">Wishlists</h2>
            {wishlistProjects.length > 0 && (
              <span className="inline-flex items-center rounded-full bg-violet-100/85 text-violet-800 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                {wishlistProjects.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={onSyncTodoist}
              disabled={isSyncingTodoist}
            >
              {isSyncingTodoist ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Sync Todoist
            </Button>
            <Button size="sm" variant="secondary" onClick={onAddWishlist}>
              <Plus className="h-4 w-4" />
              New Wishlist
            </Button>
          </div>
        </div>

        {wishlistProjects.length === 0 ? (
          <div className="rounded-3xl bg-violet-50/55 px-6 py-8 text-center text-sm text-foreground/75">
            No wishlists yet. New wishlists stay off your forecast until you flip them on.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {wishlistProjects.map((p) => renderCard(p, 'wishlist'))}
          </div>
        )}
      </section>

      {/* Collapsible Archived Strip */}
      {archivedProjects.length > 0 && (
        <section className="space-y-4 pt-2">
          <button
            type="button"
            onClick={() => setArchivedExpanded((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform duration-200',
                archivedExpanded && 'rotate-180',
              )}
            />
            <span>Archived</span>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground/75">
              {archivedProjects.length}
            </span>
          </button>

          {archivedExpanded && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {archivedProjects.map((p) => renderCard(p, 'archived'))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
