import { cn } from '@/lib/utils';

export interface ExpenseDescriptionProps {
  description: string;
  originalDescription?: string;
  paid?: boolean;
  ignored?: boolean;
  className?: string;
  originalClassName?: string;
}

/**
 * Displays an expense's current description cleanly (never crossed-out for paid status),
 * followed inline by a muted crossed-out original name ONLY when the item was renamed
 * via merge/link or edited after scraping (Todoist/Email).
 */
export function ExpenseDescription({
  description,
  originalDescription,
  paid = true,
  ignored = false,
  className,
  originalClassName,
}: ExpenseDescriptionProps) {
  const trimmedOrig = originalDescription?.trim();
  const showOriginal =
    Boolean(trimmedOrig) &&
    trimmedOrig!.toLowerCase() !== description.trim().toLowerCase();

  return (
    <span className="inline-flex items-baseline gap-1.5 min-w-0 max-w-full">
      <span
        className={cn(
          'truncate transition-colors duration-200',
          !paid && !ignored ? 'text-foreground/80' : 'text-foreground',
          className,
        )}
        title={description}
      >
        {description}
      </span>
      {showOriginal && (
        <span
          className={cn(
            'text-[11px] text-muted-foreground/75 line-through decoration-muted-foreground/60 truncate max-w-[160px] shrink-0',
            originalClassName,
          )}
          title={`Original name: ${trimmedOrig}`}
        >
          {trimmedOrig}
        </span>
      )}
    </span>
  );
}
