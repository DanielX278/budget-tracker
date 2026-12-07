import { ArrowUpCircle, ArrowDownCircle, TrendingUp, ArrowLeftRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { TransactionType } from '@/lib/types';
import { cn } from '@/lib/utils';

interface TypeBadgeProps {
  type: TransactionType;
  label?: string;
  className?: string;
  showIcon?: boolean;
}

export function TypeBadge({ type, label: customLabel, className, showIcon = true }: TypeBadgeProps) {
  let colorClass = '';
  let icon = null;
  let defaultLabel = '';

  switch (type) {
    case 'revenue':
      colorClass = 'bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-300 border-green-200 dark:border-green-800';
      icon = <ArrowUpCircle className="h-3 w-3 mr-1 shrink-0" />;
      defaultLabel = 'Revenue';
      break;
    case 'investment':
      colorClass = 'bg-yellow-100 text-yellow-700 hover:bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800';
      icon = <TrendingUp className="h-3 w-3 mr-1 shrink-0" />;
      defaultLabel = 'Investment';
      break;
    case 'transfer':
      colorClass = 'bg-slate-100 text-slate-700 hover:bg-slate-100 dark:bg-slate-800/60 dark:text-slate-300 border-slate-200 dark:border-slate-700';
      icon = <ArrowLeftRight className="h-3 w-3 mr-1 shrink-0" />;
      defaultLabel = 'Transfer';
      break;
    case 'expense':
    default:
      colorClass = 'bg-red-100 text-red-700 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-800';
      icon = <ArrowDownCircle className="h-3 w-3 mr-1 shrink-0" />;
      defaultLabel = 'Expense';
      break;
  }

  const displayLabel = customLabel || defaultLabel;

  return (
    <Badge className={cn('font-medium inline-flex items-center', colorClass, className)} title={displayLabel}>
      {showIcon && icon}
      <span className="truncate max-w-[130px]">{displayLabel}</span>
    </Badge>
  );
}
