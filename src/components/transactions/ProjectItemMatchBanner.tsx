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
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-emerald-50/95 px-2.5 py-1 text-xs text-emerald-900"
      onClick={(e) => e.stopPropagation()}
    >
      <GitMerge className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
      <span
        className="truncate max-w-[300px] tabular-nums"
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
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-emerald-800">
          {reasons.map(formatProjectItemMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onMerge}
        className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
      >
        Merge
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss planned item match"
        aria-label="Dismiss planned item match"
        className="rounded-full p-0.5 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
