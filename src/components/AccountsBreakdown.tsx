import { useMemo, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { EyeOff } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Button } from '@/components/ui/button';
import { ChartTooltip } from '@/components/analytics/ChartTooltip';
import { CATEGORY_PALETTE } from '@/lib/analytics/chartColors';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { formatCompact } from '@/lib/analytics/buckets';
import type { Currency } from '@/lib/types';

export function AccountsBreakdown() {
  const { accounts, baseCurrency, ratesVersion } = useData();
  const [includeExcluded, setIncludeExcluded] = useState(true);

  const hasExcluded = useMemo(
    () => accounts.some(a => a.excludeFromProjection),
    [accounts],
  );

  const filteredAccounts = useMemo(
    () => (includeExcluded ? accounts : accounts.filter(a => !a.excludeFromProjection)),
    [accounts, includeExcluded],
  );

  const { rows, total, byCurrency } = useMemo(() => {
    void ratesVersion;
    const rows = filteredAccounts.map((a, i) => ({
      id: a.id,
      name: a.name,
      currency: a.currency,
      native: a.balance,
      value: convertCurrency(a.balance, a.currency, baseCurrency),
      color: CATEGORY_PALETTE[i % CATEGORY_PALETTE.length],
      excluded: !!a.excludeFromProjection,
    })).sort((a, b) => b.value - a.value);

    const total = rows.reduce((s, r) => s + r.value, 0);

    const byCurrency = new Map<Currency, { native: number; inBase: number }>();
    for (const a of filteredAccounts) {
      const inBase = convertCurrency(a.balance, a.currency, baseCurrency);
      const prev = byCurrency.get(a.currency) ?? { native: 0, inBase: 0 };
      byCurrency.set(a.currency, { native: prev.native + a.balance, inBase: prev.inBase + inBase });
    }
    return { rows, total, byCurrency };
  }, [filteredAccounts, baseCurrency, ratesVersion]);

  if (accounts.length === 0) {
    return null;
  }

  const sortedCurrencies = Array.from(byCurrency.entries()).sort((a, b) => b[1].inBase - a[1].inBase);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Material-You Ocean Container: Account Distribution */}
      <section className="lg:col-span-2 rounded-[32px] bg-[#E8F4FD] p-6 sm:p-7 flex flex-col justify-between gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
              Account distribution
            </h2>
            <p className="text-xs text-foreground/75">
              Balances normalized to <span className="font-mono font-medium">{baseCurrency}</span> for comparison.
            </p>
          </div>
          {hasExcluded && (
            <Button
              variant="secondary"
              size="xs"
              className="bg-white/90 hover:bg-white text-foreground/85 gap-1.5"
              onClick={() => setIncludeExcluded(v => !v)}
            >
              <EyeOff className="h-3.5 w-3.5" />
              {includeExcluded ? 'Hide excluded' : 'Show excluded'}
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
          <div className="relative h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows}
                  innerRadius={62}
                  outerRadius={96}
                  paddingAngle={2.5}
                  dataKey="value"
                  nameKey="name"
                  stroke="#E8F4FD"
                  strokeWidth={3}
                >
                  {rows.map((r, i) => <Cell key={i} fill={r.color} />)}
                </Pie>
                <Tooltip content={<ChartTooltip showZero />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="text-xs font-medium text-foreground/75">
                Total
              </div>
              <div className="text-xl font-bold tracking-tight text-[#0C4A6E] tabular-nums">
                {formatCompact(total)}
              </div>
              <div className="text-[11px] font-mono font-medium text-foreground/75">{baseCurrency}</div>
            </div>
          </div>

          <div className="space-y-3">
            {rows.map(r => (
              <div key={r.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                  <span className="font-medium text-foreground truncate">{r.name}</span>
                  <span className="text-[11px] font-mono text-foreground/75 shrink-0">{r.currency}</span>
                  {r.excluded && (
                    <span title="Excluded from cash flow" className="inline-flex shrink-0">
                      <EyeOff className="h-3.5 w-3.5 text-foreground/75" />
                    </span>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="font-semibold tabular-nums text-foreground">
                    {formatCurrency(r.value, baseCurrency)}
                  </div>
                  {r.currency !== baseCurrency && (
                    <div className="text-[11px] text-foreground/75 tabular-nums">
                      {formatCurrency(r.native, r.currency)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Warm-Stone Sheet: Currency Exposure */}
      <section className="rounded-[32px] bg-[#F4F3EF] p-6 sm:p-7 flex flex-col gap-5">
        <div className="space-y-0.5">
          <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
            Currency exposure
          </h2>
          <p className="text-xs text-muted-foreground">
            Share of net liquidity held in each currency.
          </p>
        </div>

        <div className="divide-y divide-[#E4E2DC]/75">
          {sortedCurrencies.map(([cur, { native, inBase }]) => {
            const pct = total > 0 ? Math.max(0, (inBase / total) * 100) : 0;
            return (
              <div key={cur} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                      {cur}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums text-foreground">
                      {formatCurrency(inBase, baseCurrency)}
                    </div>
                    {cur !== baseCurrency && (
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {formatCurrency(native, cur as Currency)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="h-2 rounded-full bg-black/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0369A1] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
