import { FolderOpen, ShieldAlert, Tag, X } from 'lucide-react';
import { formatDisplayDate } from '@/lib/utils';
import type { ProjectSuggestion } from '@/lib/project-matcher';

interface ProjectSuggestionBannerProps {
  suggestion: ProjectSuggestion;
  onApply: (projectId: string, estimateBudgetId?: string) => void;
  onDismiss: () => void;
}

function formatDateRangeHint(startDate?: string, endDate?: string): string {
  if (startDate && endDate) {
    if (startDate === endDate) return formatDisplayDate(startDate);
    return `${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)}`;
  }
  if (startDate) return `from ${formatDisplayDate(startDate)}`;
  if (endDate) return `until ${formatDisplayDate(endDate)}`;
  return '';
}

export function ProjectSuggestionBanner({
  suggestion,
  onApply,
  onDismiss,
}: ProjectSuggestionBannerProps) {
  const { project, recommendedEstimate, estimateMatchReason, otherEstimates } = suggestion;
  const dateHint = formatDateRangeHint(project.startDate, project.endDate);
  const isEmergencyFallback = Boolean(
    recommendedEstimate?.isEmergency || estimateMatchReason === 'emergency-fallback',
  );
  const quickEstimates = !recommendedEstimate || isEmergencyFallback ? otherEstimates.slice(0, 3) : [];

  return (
    <div
      className={
        isEmergencyFallback
          ? 'mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-red-200 bg-red-50/90 px-2 py-0.5 text-[11px] text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200'
          : 'mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50/90 px-2 py-0.5 text-[11px] text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200'
      }
      onClick={(e) => e.stopPropagation()}
    >
      {isEmergencyFallback ? (
        <ShieldAlert className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" />
      ) : (
        <FolderOpen className="h-3 w-3 shrink-0 text-teal-600 dark:text-teal-400" />
      )}

      {recommendedEstimate ? (
        <>
          <span
            className="truncate max-w-[260px]"
            title={
              isEmergencyFallback
                ? `No category estimate matched in "${project.name}" (${dateHint}) — assign to "${recommendedEstimate.description}"`
                : `Matches project "${project.name}" (${dateHint}) → "${recommendedEstimate.description}"`
            }
          >
            Suggested:{' '}
            <strong className="font-semibold">{project.name}</strong>
            <span className="mx-1 opacity-60">›</span>
            <strong className="font-semibold">{recommendedEstimate.description}</strong>
          </span>
          <button
            type="button"
            onClick={() => onApply(project.id, recommendedEstimate.id)}
            className={
              isEmergencyFallback
                ? 'rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400 transition-colors cursor-pointer'
                : 'rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 transition-colors cursor-pointer'
            }
          >
            Assign to {recommendedEstimate.description}
          </button>
          <button
            type="button"
            onClick={() => onApply(project.id, undefined)}
            className={
              isEmergencyFallback
                ? 'rounded border border-red-300 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-red-800 hover:bg-red-100 dark:border-red-700 dark:bg-red-900/50 dark:text-red-200 dark:hover:bg-red-900 transition-colors cursor-pointer'
                : 'rounded border border-teal-300 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-900/50 dark:text-teal-200 dark:hover:bg-teal-900 transition-colors cursor-pointer'
            }
          >
            Project only
          </button>
          {quickEstimates.map(est => (
            <button
              key={est.id}
              type="button"
              onClick={() => onApply(project.id, est.id)}
              title={`Assign to "${project.name} > ${est.description}"`}
              className="inline-flex items-center gap-0.5 rounded border border-red-200 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200 dark:hover:bg-red-900 transition-colors cursor-pointer"
            >
              <Tag className="h-2.5 w-2.5 opacity-70" />
              {est.description}
            </button>
          ))}
        </>
      ) : (
        <>
          <span
            className="truncate max-w-[220px]"
            title={`Transaction date falls within "${project.name}" (${dateHint})`}
          >
            Matches project:{' '}
            <strong className="font-semibold">{project.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => onApply(project.id, undefined)}
            className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 transition-colors cursor-pointer"
          >
            Assign
          </button>
          {quickEstimates.map(est => (
            <button
              key={est.id}
              type="button"
              onClick={() => onApply(project.id, est.id)}
              title={`Assign to "${project.name} > ${est.description}"`}
              className="inline-flex items-center gap-0.5 rounded border border-teal-300 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-900/50 dark:text-teal-200 dark:hover:bg-teal-900 transition-colors cursor-pointer"
            >
              <Tag className="h-2.5 w-2.5 opacity-70" />
              {est.description}
            </button>
          ))}
        </>
      )}

      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss project suggestion"
        aria-label="Dismiss project suggestion"
        className={
          isEmergencyFallback
            ? 'rounded p-0.5 text-red-600 hover:bg-red-200/70 dark:text-red-300 dark:hover:bg-red-800/70 transition-colors cursor-pointer'
            : 'rounded p-0.5 text-teal-600 hover:bg-teal-200/70 dark:text-teal-300 dark:hover:bg-teal-800/70 transition-colors cursor-pointer'
        }
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
