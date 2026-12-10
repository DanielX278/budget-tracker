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
      colorClass = 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80 border-transparent';
      icon = <ArrowUpCircle className="h-3 w-3 mr-1 shrink-0 text-emerald-700" />;
      defaultLabel = 'Revenue';
      break;
    case 'investment':
      colorClass = 'bg-amber-50 text-amber-800 hover:bg-amber-100/80 border-transparent';
      icon = <TrendingUp className="h-3 w-3 mr-1 shrink-0 text-amber-700" />;
      defaultLabel = 'Investment';
      break;
    case 'transfer':
      colorClass = 'bg-muted text-foreground/80 hover:bg-accent border-transparent';
      icon = <ArrowLeftRight className="h-3 w-3 mr-1 shrink-0 text-muted-foreground" />;
      defaultLabel = 'Transfer';
      break;
    case 'expense':
    default:
      colorClass = 'bg-rose-50 text-rose-800 hover:bg-rose-100/80 border-transparent';
      icon = <ArrowDownCircle className="h-3 w-3 mr-1 shrink-0 text-rose-700" />;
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
