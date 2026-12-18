import { CalendarCheck2, Calculator, Eye, EyeOff, Pencil, Repeat, Trash2 } from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import {
  getEstimateDailyRate,
  getEstimateMonthlyEquivalent,
  getNextRecurringOccurrence,
} from '@/lib/recurring-matcher';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import { cn, formatDisplayDate } from '@/lib/utils';
import type { Account, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TypeAccountCell } from '@/components/transactions/TypeAccountCell';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatRelativeNextDay(nextDate: Date, todayDate: Date): string {
  const diffDays = Math.round(
    (Date.UTC(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()) -
      Date.UTC(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate())) /
      86_400_000,
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays}d`;
}

interface RecurringListFeedProps {
  layout?: 'feed' | 'table';
  items: RecurringTransaction[];
  transactions: Transaction[];
  accounts: Account[];
  accountById: Map<string, Account>;
  projects: Project[];
  projectItems: ProjectItem[];
  existingCategories: string[];
  onUpdateRecurring: (rt: RecurringTransaction) => void;
  onLinkToProject: (rt: RecurringTransaction, projectId: string, projectName: string, estimateBudgetId?: string) => void;
  onSelectAccount: (rt: RecurringTransaction, accountId: string | undefined) => void;
  onCreateProject: (name: string) => string | void;
  onPayToday: (rt: RecurringTransaction) => void;
  onToggleIgnored: (id: string) => void;
  onEdit: (rt: RecurringTransaction) => void;
  onDelete: (rt: RecurringTransaction) => void;
}

export function RecurringListFeed({
  layout = 'feed',
  items,
  transactions,
  accounts,
  accountById,
  projects,
  projectItems,
  existingCategories,
  onUpdateRecurring,
  onLinkToProject,
  onSelectAccount,
  onCreateProject,
  onPayToday,
  onToggleIgnored,
  onEdit,
  onDelete,
}: RecurringListFeedProps) {
  if (items.length === 0) {
    return (
      <p className="text-center text-sm text-muted-foreground py-8">
        No recurring transactions yet. Click &ldquo;Add Recurring&rdquo; to create one.
      </p>
    );
  }

  const todayLocal = new Date();
  todayLocal.setHours(0, 0, 0, 0);

  if (layout === 'table') {
    return (
      <div className="rounded-2xl bg-white/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-black/[0.06] text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-3 pl-4 pr-2.5 min-w-[180px]">Description</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Schedule</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Category</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Project</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Account</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Amount</th>
                <th className="py-3 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] text-sm">
              {items.map(rt => {
                const nextPaymentDate = getNextRecurringOccurrence(rt, transactions, todayLocal);
                const nextPaymentTooltip = [
                  `Start date: ${formatDisplayDate(rt.startDate)}`,
                  rt.anchorDate ? `Cycle reset: ${formatDisplayDate(rt.anchorDate)}` : null,
                  rt.endDate ? `Ends: ${formatDisplayDate(rt.endDate)}` : null,
                ].filter(Boolean).join(' · ');

                const eff = getEffectiveCashflowType(rt, accountById);
                const amountColor =
                  eff === 'revenue'
                    ? 'text-emerald-700'
                    : eff === 'investment'
                      ? 'text-amber-800'
                      : eff === null
                        ? 'text-muted-foreground'
                        : 'text-foreground';
                const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';

                return (
                  <tr
                    key={rt.id}
                    className={cn(
                      'group hover:bg-black/[0.02] transition-colors',
                      rt.ignored && 'opacity-45 grayscale-[0.6]',
                    )}
                  >
                    <td className="py-2.5 pl-4 pr-2.5 align-middle">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {rt.ignored ? (
                            <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <Repeat className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                          <span className="font-medium text-foreground truncate">{rt.description}</span>
                          {rt.variableAmount && (
                            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 shrink-0">
                              Variable
                            </span>
                          )}
                        </div>
                        {rt.matchAliases && rt.matchAliases.length > 0 && (
                          <div className="text-[11px] text-muted-foreground truncate">
                            Matches: {rt.matchAliases.join(', ')}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap" title={nextPaymentTooltip}>
                      <div className="text-xs font-medium capitalize text-foreground">{rt.frequency}</div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {nextPaymentDate
                          ? `${formatDisplayDate(formatYMD(nextPaymentDate))} · ${formatRelativeNextDay(nextPaymentDate, todayLocal)}`
                          : rt.endDate
                            ? 'Ended'
                            : 'No upcoming date'}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      <div className={cn(!rt.category && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <CategoryCell
                          category={rt.category}
                          projectId={rt.projectId}
                          estimateBudgetId={rt.estimateBudgetId}
                          description={rt.description}
                          onSelect={(cat) => onUpdateRecurring({ ...rt, category: cat })}
                          onLinkToProject={(projId, catName, estId) => onLinkToProject(rt, projId, catName, estId)}
                          existingCategories={existingCategories}
                          disabled={rt.ignored}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      <div className={cn(!rt.projectId && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <ProjectCell
                          projectId={rt.projectId}
                          estimateBudgetId={rt.estimateBudgetId}
                          projects={projects}
                          projectItems={projectItems}
                          onSelect={(projId, estId) => onUpdateRecurring({ ...rt, projectId: projId, estimateBudgetId: estId })}
                          onCreateProject={onCreateProject}
                          disabled={rt.ignored}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      <div className={cn(!rt.accountId && rt.type !== 'transfer' && rt.type !== 'investment' && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <TypeAccountCell
                          type={rt.type}
                          accountId={rt.accountId}
                          toAccountId={rt.toAccountId}
                          description={rt.description}
                          accounts={accounts}
                          onSelectAccount={(accId) => onSelectAccount(rt, accId)}
                          disabled={rt.ignored}
                        />
                      </div>
                    </td>
                    <td className={cn('py-2.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap align-middle', amountColor)}>
                      {prefix}{formatCurrency(rt.amount, rt.currency)}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap align-middle">
                      <div className="inline-flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          disabled={rt.ignored || !nextPaymentDate}
                          onClick={() => onPayToday(rt)}
                          title={
                            rt.ignored
                              ? 'Unhide to pay today'
                              : !nextPaymentDate
                                ? 'No upcoming payment'
                                : rt.type === 'revenue'
                                  ? 'Receive today'
                                  : 'Pay today'
                          }
                          className="text-muted-foreground hover:text-emerald-700 hover:bg-emerald-50"
                        >
                          <CalendarCheck2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onToggleIgnored(rt.id)}
                          title={rt.ignored ? 'Unhide' : 'Hide from calculations'}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {rt.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onEdit(rt)}
                          title="Edit recurring transaction"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onDelete(rt)}
                          title="Delete recurring transaction"
                          className="text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {items.map(rt => {
        const nextPaymentDate = getNextRecurringOccurrence(rt, transactions, todayLocal);
        const nextPaymentTooltip = [
          `Start date: ${formatDisplayDate(rt.startDate)}`,
          rt.anchorDate ? `Cycle reset: ${formatDisplayDate(rt.anchorDate)}` : null,
          rt.endDate ? `Ends: ${formatDisplayDate(rt.endDate)}` : null,
        ].filter(Boolean).join(' · ');

        const eff = getEffectiveCashflowType(rt, accountById);
        const amountColor =
          eff === 'revenue'
            ? 'text-emerald-700'
            : eff === 'investment'
              ? 'text-amber-800'
              : eff === null
                ? 'text-muted-foreground'
                : 'text-foreground';
        const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';

        return (
          <div
            key={rt.id}
            className={cn(
              'group rounded-2xl bg-white/75 hover:bg-white px-4 py-3 transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-3',
              rt.ignored && 'opacity-45 grayscale-[0.6]',
            )}
          >
            {/* Left: title + icon/frequency + inline soft project + schedule/aliases */}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[15px] font-medium text-foreground truncate" title={rt.description}>
                  {rt.description}
                </span>
                <span className="inline-flex text-muted-foreground shrink-0" title={rt.ignored ? 'Hidden from calculations' : 'Recurring'}>
                  {rt.ignored ? <EyeOff className="h-3.5 w-3.5" /> : <Repeat className="h-3.5 w-3.5" />}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground capitalize shrink-0">
                  {rt.frequency}
                </span>
                {rt.variableAmount && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 shrink-0">
                    Variable
                  </span>
                )}
                <div
                  className={cn(
                    'inline-flex items-center gap-1 min-w-0 shrink',
                    !rt.projectId &&
                      !rt.ignored &&
                      'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150',
                    !rt.projectId && rt.ignored && 'hidden',
                  )}
                >
                  <span aria-hidden="true" className="text-[13px] text-muted-foreground/45 select-none shrink-0">
                    /
                  </span>
                  <ProjectCell
                    triggerVariant="soft"
                    projectId={rt.projectId}
                    estimateBudgetId={rt.estimateBudgetId}
                    projects={projects}
                    projectItems={projectItems}
                    onSelect={(projId, estId) => onUpdateRecurring({ ...rt, projectId: projId, estimateBudgetId: estId })}
                    onCreateProject={onCreateProject}
                    disabled={rt.ignored}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums" title={nextPaymentTooltip}>
                {nextPaymentDate ? (
                  <>
                    <span>Next {formatDisplayDate(formatYMD(nextPaymentDate))}</span>
                    <span className="text-foreground/70 font-medium">
                      · {formatRelativeNextDay(nextPaymentDate, todayLocal)}
                    </span>
                  </>
                ) : (
                  <span>{rt.endDate ? 'Ended' : 'No upcoming date'}</span>
                )}
                {rt.matchAliases && rt.matchAliases.length > 0 && (
                  <span className="truncate">
                    · Matches: {rt.matchAliases.join(', ')}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Right-aligned Category + Centered Account + Amount + hover actions */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0 ml-auto">
              <div
                className={cn(
                  'flex items-center justify-end shrink-0',
                  !rt.category && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150',
                )}
              >
                <CategoryCell
                  category={rt.category}
                  projectId={rt.projectId}
                  estimateBudgetId={rt.estimateBudgetId}
                  description={rt.description}
                  onSelect={(cat) => onUpdateRecurring({ ...rt, category: cat })}
                  onLinkToProject={(projId, catName, estId) => onLinkToProject(rt, projId, catName, estId)}
                  existingCategories={existingCategories}
                  disabled={rt.ignored}
                />
              </div>

              <div
                className={cn(
                  'flex items-center justify-center sm:w-[110px] shrink-0',
                  !rt.accountId && rt.type !== 'transfer' && rt.type !== 'investment' && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150',
                )}
              >
                <TypeAccountCell
                  type={rt.type}
                  accountId={rt.accountId}
                  toAccountId={rt.toAccountId}
                  description={rt.description}
                  accounts={accounts}
                  onSelectAccount={(accId) => onSelectAccount(rt, accId)}
                  disabled={rt.ignored}
                  className="max-w-full"
                />
              </div>

              <span className={cn('text-[15px] font-semibold tabular-nums whitespace-nowrap min-w-[88px] sm:min-w-[92px] text-right', amountColor)}>
                {prefix}{formatCurrency(rt.amount, rt.currency)}
              </span>

              <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={rt.ignored || !nextPaymentDate}
                  onClick={() => onPayToday(rt)}
                  title={
                    rt.ignored
                      ? 'Unhide to pay today'
                      : !nextPaymentDate
                        ? 'No upcoming payment'
                        : rt.type === 'revenue'
                          ? 'Receive today'
                          : 'Pay today'
                  }
                  className="text-muted-foreground hover:text-emerald-700 hover:bg-emerald-50"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onToggleIgnored(rt.id)}
                  title={rt.ignored ? 'Unhide' : 'Hide from calculations'}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {rt.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onEdit(rt)}
                  title="Edit recurring transaction"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onDelete(rt)}
                  title="Delete recurring transaction"
                  className="text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface EstimatesListFeedProps {
  layout?: 'feed' | 'table';
  items: RecurringTransaction[];
  existingCategories: string[];
  onUpdateEstimate: (est: RecurringTransaction) => void;
  onToggleIgnored: (id: string) => void;
  onEdit: (est: RecurringTransaction) => void;
  onConvertToRecurring: (est: RecurringTransaction) => void;
  onDelete: (est: RecurringTransaction) => void;
}

export function EstimatesListFeed({
  layout = 'feed',
  items,
  existingCategories,
  onUpdateEstimate,
  onToggleIgnored,
  onEdit,
  onConvertToRecurring,
  onDelete,
}: EstimatesListFeedProps) {
  if (items.length === 0) {
    return (
      <p className="text-center text-sm text-muted-foreground py-8">
        No estimates yet. Click &ldquo;Add Estimate&rdquo; or convert an existing recurring transaction.
      </p>
    );
  }

  if (layout === 'table') {
    return (
      <div className="rounded-2xl bg-white/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-black/[0.06] text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="py-3 pl-4 pr-2.5 min-w-[180px]">Estimate</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Rate</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Category</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Project Days</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Amount</th>
                <th className="py-3 pl-2 pr-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] text-sm">
              {items.map(est => {
                const daily = getEstimateDailyRate(est.amount, est.frequency);
                const monthly = getEstimateMonthlyEquivalent(est.amount, est.frequency);
                const isRev = est.type === 'revenue';

                return (
                  <tr
                    key={est.id}
                    className={cn(
                      'group hover:bg-black/[0.02] transition-colors',
                      est.ignored && 'opacity-45 grayscale-[0.6]',
                    )}
                  >
                    <td className="py-2.5 pl-4 pr-2.5 align-middle">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sky-700 shrink-0">
                          {est.ignored ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Calculator className="h-3.5 w-3.5" />}
                        </span>
                        <button
                          type="button"
                          onClick={() => onEdit(est)}
                          className="font-medium text-foreground hover:underline text-left cursor-pointer truncate"
                          title="Click to edit estimate"
                        >
                          {est.description}
                        </button>
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 capitalize shrink-0">
                          {est.frequency}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-muted-foreground tabular-nums whitespace-nowrap align-middle">
                      ≈ {formatCurrency(daily, est.currency)}/day
                      {est.frequency !== 'monthly' && ` · ${formatCurrency(monthly, est.currency)}/30d`}
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      <div className={cn(!est.category && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <CategoryCell
                          category={est.category}
                          description={est.description}
                          onSelect={(cat) => onUpdateEstimate({ ...est, category: cat })}
                          existingCategories={existingCategories}
                          disabled={est.ignored}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                        <Checkbox
                          checked={!!est.ignoreDuringProjectDays}
                          disabled={est.ignored}
                          onCheckedChange={(checked) =>
                            onUpdateEstimate({ ...est, ignoreDuringProjectDays: checked === true })
                          }
                        />
                        <span className={est.ignoreDuringProjectDays ? 'text-foreground font-medium' : ''}>
                          Skip
                        </span>
                      </label>
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap align-middle',
                        isRev ? 'text-emerald-700' : 'text-foreground',
                      )}
                    >
                      {isRev ? '+' : '−'}{formatCurrency(est.amount, est.currency)}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap align-middle">
                      <div className="inline-flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onToggleIgnored(est.id)}
                          title={est.ignored ? 'Include estimate in projections' : 'Pause estimate'}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {est.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onEdit(est)}
                          title="Edit estimate"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onConvertToRecurring(est)}
                          title="Convert back to regular recurring transaction"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Repeat className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onDelete(est)}
                          title="Delete estimate"
                          className="text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {items.map(est => {
        const daily = getEstimateDailyRate(est.amount, est.frequency);
        const monthly = getEstimateMonthlyEquivalent(est.amount, est.frequency);
        const isRev = est.type === 'revenue';

        return (
          <div
            key={est.id}
            className={cn(
              'group rounded-2xl bg-white/75 hover:bg-white px-4 py-3 transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-3',
              est.ignored && 'opacity-45 grayscale-[0.6]',
            )}
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span className="mt-0.5 text-sky-700 shrink-0">
                {est.ignored ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Calculator className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEdit(est)}
                    className="text-[15px] font-medium text-foreground hover:underline text-left cursor-pointer truncate"
                    title="Click to edit estimate"
                  >
                    {est.description}
                  </button>
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 capitalize shrink-0">
                    {est.frequency}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  ≈ {formatCurrency(daily, est.currency)}/day
                  {est.frequency !== 'monthly' && ` · ${formatCurrency(monthly, est.currency)}/30d`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0 ml-auto">
              <div className={cn(!est.category && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                <CategoryCell
                  category={est.category}
                  description={est.description}
                  onSelect={(cat) => onUpdateEstimate({ ...est, category: cat })}
                  existingCategories={existingCategories}
                  disabled={est.ignored}
                />
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none whitespace-nowrap">
                <Checkbox
                  checked={!!est.ignoreDuringProjectDays}
                  disabled={est.ignored}
                  onCheckedChange={(checked) =>
                    onUpdateEstimate({ ...est, ignoreDuringProjectDays: checked === true })
                  }
                />
                <span className={est.ignoreDuringProjectDays ? 'text-foreground font-medium' : ''}>
                  Skip project days
                </span>
              </label>

              <span
                className={cn(
                  'text-[15px] font-semibold tabular-nums whitespace-nowrap min-w-[88px] text-right',
                  isRev ? 'text-emerald-700' : 'text-foreground',
                )}
              >
                {isRev ? '+' : '−'}{formatCurrency(est.amount, est.currency)}
              </span>

              <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onToggleIgnored(est.id)}
                  title={est.ignored ? 'Include estimate in projections' : 'Pause estimate'}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {est.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onEdit(est)}
                  title="Edit estimate"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onConvertToRecurring(est)}
                  title="Convert back to regular recurring transaction"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Repeat className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onDelete(est)}
                  title="Delete estimate"
                  className="text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
