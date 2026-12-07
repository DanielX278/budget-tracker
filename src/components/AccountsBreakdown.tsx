import { useMemo, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Wallet, Coins, EyeOff } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChartTooltip } from '@/components/analytics/ChartTooltip';
import { CATEGORY_PALETTE, CHART } from '@/lib/analytics/chartColors';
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
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-4 w-4" /> Account distribution
          </CardTitle>
          <CardDescription>Normalized to {baseCurrency} for comparison.</CardDescription>
          {hasExcluded && (
            <CardAction>
              <Button
                variant={includeExcluded ? 'outline' : 'secondary'}
                size="sm"
                className="h-7 text-xs gap-1.5"
                onClick={() => setIncludeExcluded(v => !v)}
              >
                <EyeOff className="h-3.5 w-3.5" />
                {includeExcluded ? 'Hide excluded' : 'Show excluded'}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="relative h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rows}
                    innerRadius={60}
                    outerRadius={95}
                    paddingAngle={2}
                    dataKey="value"
                    nameKey="name"
                    stroke="var(--background)"
                    strokeWidth={3}
                  >
                    {rows.map((r, i) => <Cell key={i} fill={r.color} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip showZero />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total</div>
                <div className="text-lg font-bold" style={{ color: CHART.cash }}>
                  {formatCompact(total)}
                </div>
                <div className="text-[10px] text-muted-foreground">{baseCurrency}</div>
              </div>
            </div>
            <div className="space-y-2">
              {rows.map(r => (
                <div key={r.id} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
                    <span className="truncate">{r.name}</span>
                    <span className="text-[10px] text-muted-foreground">{r.currency}</span>
                    {r.excluded && (
                      <span title="Excluded from cash flow" className="inline-flex shrink-0">
                        <EyeOff className="h-3 w-3 text-muted-foreground" />
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-medium tabular-nums">{formatCurrency(r.value, baseCurrency)}</div>
                    {r.currency !== baseCurrency && (
                      <div className="text-[10px] text-muted-foreground tabular-nums">
                        {formatCurrency(r.native, r.currency)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="h-4 w-4" /> Currency exposure
          </CardTitle>
          <CardDescription>Your net worth by currency.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/60">
          {sortedCurrencies.map(([cur, { native, inBase }]) => {
            const pct = total > 0 ? (inBase / total) * 100 : 0;
            return (
              <div key={cur} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{cur}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{pct.toFixed(1)}%</span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums">{formatCurrency(inBase, baseCurrency)}</div>
                    {cur !== baseCurrency && (
                      <div className="text-[10px] text-muted-foreground tabular-nums">
                        {formatCurrency(native, cur as Currency)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: CHART.cash,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
