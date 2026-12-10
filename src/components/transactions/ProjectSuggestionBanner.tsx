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
          ? 'mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-rose-50/95 px-2.5 py-1 text-xs text-rose-900'
          : 'mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-teal-50/95 px-2.5 py-1 text-xs text-teal-900'
      }
      onClick={(e) => e.stopPropagation()}
    >
      {isEmergencyFallback ? (
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-700" />
      ) : (
        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-teal-700" />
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
                ? 'rounded-full bg-rose-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-800 transition-colors cursor-pointer'
                : 'rounded-full bg-teal-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer'
            }
          >
            Assign to {recommendedEstimate.description}
          </button>
          <button
            type="button"
            onClick={() => onApply(project.id, undefined)}
            className={
              isEmergencyFallback
                ? 'rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-medium text-rose-800 hover:bg-white transition-colors cursor-pointer'
                : 'rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-white transition-colors cursor-pointer'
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
              className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-medium text-rose-800 hover:bg-white transition-colors cursor-pointer"
            >
              <Tag className="h-3 w-3 opacity-70" />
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
            className="rounded-full bg-teal-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer"
          >
            Assign
          </button>
          {quickEstimates.map(est => (
            <button
              key={est.id}
              type="button"
              onClick={() => onApply(project.id, est.id)}
              title={`Assign to "${project.name} > ${est.description}"`}
              className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-white transition-colors cursor-pointer"
            >
              <Tag className="h-3 w-3 opacity-70" />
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
            ? 'rounded-full p-0.5 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer'
            : 'rounded-full p-0.5 text-teal-700 hover:bg-teal-100 transition-colors cursor-pointer'
        }
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
