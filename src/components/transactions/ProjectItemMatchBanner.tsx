import { GitMerge, X } from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { formatProjectItemMatchReason, type ProjectItemMatch } from '@/lib/project-matcher';

interface ProjectItemMatchBannerProps {
  match: ProjectItemMatch;
  onMerge: () => void;
  onDismiss: () => void;
}

export function ProjectItemMatchBanner({
  match,
  onMerge,
  onDismiss,
}: ProjectItemMatchBannerProps) {
  const { project, item, parentEstimate, reasons } = match;
  const pathTitle = parentEstimate
    ? `${project.name} › ${parentEstimate.description} › ${item.description}`
    : `${project.name} › ${item.description}`;

  return (
    <div
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/90 px-2 py-0.5 text-[11px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
      onClick={(e) => e.stopPropagation()}
    >
      <GitMerge className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span
        className="truncate max-w-[300px]"
        title={`Matches planned project item "${pathTitle}" (${formatCurrency(item.amount, item.currency)})`}
      >
        Matches planned:{' '}
        <strong className="font-semibold">{project.name}</strong>
        {parentEstimate && (
          <>
            <span className="mx-1 opacity-60">›</span>
            <span className="font-medium">{parentEstimate.description}</span>
          </>
        )}
        <span className="mx-1 opacity-60">›</span>
        <strong className="font-semibold">{item.description}</strong>{' '}
        ({formatCurrency(item.amount, item.currency)})
      </span>
      {reasons.length > 0 && (
        <span className="rounded bg-emerald-100 px-1 py-0 text-[10px] text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300">
          {reasons.map(formatProjectItemMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onMerge}
        className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 transition-colors cursor-pointer"
      >
        Merge
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss planned item match"
        aria-label="Dismiss planned item match"
        className="rounded p-0.5 text-emerald-600 hover:bg-emerald-200/70 dark:text-emerald-300 dark:hover:bg-emerald-800/70 transition-colors cursor-pointer"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
