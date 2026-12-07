import { formatCurrency } from '@/lib/currency-service';
import { useData } from '@/contexts/DataContext';
import { cn } from '@/lib/utils';

interface PayloadEntry {
  name?: string;
  value?: number | [number, number];
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

export interface ExtraTooltipRow {
  label: string;
  value: string;
  color?: string;
  tone?: 'default' | 'positive' | 'negative';
  separatorAbove?: boolean;
}

interface Props {
  active?: boolean;
  payload?: PayloadEntry[];
  label?: string;
  /** Show items whose value is exactly 0. Default: false. */
  showZero?: boolean;
  /** Optional title override */
  title?: string;
  /** Format absolute values (drop sign on display) */
  absValues?: boolean;
  className?: string;
  /** Filter what dataKeys to include */
  include?: (key: string) => boolean;
  /** Reorder labels for some series */
  labelMap?: Record<string, string>;
  /** Optional computed extra rows derived from the hovered data point */
  extraRows?: (row: Record<string, unknown>) => ExtraTooltipRow[];
  /** Optional muted hint line at the bottom of the tooltip */
  footer?: string | ((row: Record<string, unknown>) => string | null);
}

export function ChartTooltip({
  active,
  payload,
  label,
  showZero = false,
  title,
  absValues,
  className,
  include,
  labelMap,
  extraRows,
  footer,
}: Props) {
  const { baseCurrency } = useData();
  if (!active || !payload || payload.length === 0) return null;

  const rowPayload = payload[0]?.payload ?? {};

  const filtered = payload.filter(p => {
    if (typeof p.value !== 'number' || Number.isNaN(p.value)) return false;
    if (!showZero && p.value === 0) return false;
    if (include && p.dataKey && !include(String(p.dataKey))) return false;
    return true;
  });

  const computedExtras = extraRows ? extraRows(rowPayload) : [];
  const footerText = typeof footer === 'function' ? footer(rowPayload) : footer;

  if (filtered.length === 0 && computedExtras.length === 0) return null;

  return (
    <div
      className={cn(
        'rounded-lg border bg-popover/95 backdrop-blur-md shadow-lg px-3 py-2 min-w-[175px]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-semibold">{title ?? label}</span>
        {rowPayload.projected === true && (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400">
            Forecast
          </span>
        )}
      </div>
      <div className="space-y-1">
        {filtered.map((p, i) => {
          const displayKey = labelMap?.[String(p.dataKey)] ?? p.name ?? p.dataKey ?? '';
          const numericVal = typeof p.value === 'number' ? p.value : 0;
          const displayVal = absValues ? Math.abs(numericVal) : numericVal;
          return (
            <div key={`${p.dataKey}-${i}`} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="text-muted-foreground truncate">{String(displayKey)}</span>
              </div>
              <span className="font-medium tabular-nums whitespace-nowrap">
                {formatCurrency(displayVal, baseCurrency)}
              </span>
            </div>
          );
        })}

        {computedExtras.map((extra, idx) => (
          <div
            key={`extra-${idx}`}
            className={cn(
              'flex items-center justify-between gap-3 text-xs',
              extra.separatorAbove && 'pt-1 mt-1 border-t border-border/60',
            )}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {extra.color && (
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: extra.color }}
                />
              )}
              <span className="text-muted-foreground truncate">{extra.label}</span>
            </div>
            <span
              className={cn(
                'font-medium tabular-nums whitespace-nowrap',
                extra.tone === 'positive' && 'text-emerald-600 dark:text-emerald-400',
                extra.tone === 'negative' && 'text-red-600 dark:text-red-400',
              )}
            >
              {extra.value}
            </span>
          </div>
        ))}
      </div>

      {footerText && (
        <div className="mt-1.5 pt-1.5 border-t border-border/50 text-[10px] text-muted-foreground/85">
          {footerText}
        </div>
      )}
    </div>
  );
}
