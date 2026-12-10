'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  PieChart,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { ExpenseSummaryResponse } from '@/types';
import { formatCurrency } from '@/lib/timeUtils';

function getKarachiMonth(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .slice(0, 7);
}

function formatPkr(amount: number): string {
  return `PKR ${formatCurrency(Math.round(amount))}`;
}

export default function AdminExpenseAnalytics({
  onManageExpenses,
}: {
  onManageExpenses: () => void;
}) {
  const currentMonthPkt = useMemo(() => getKarachiMonth(), []);
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const [summary, setSummary] = useState<ExpenseSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const query = period === 'all' ? 'month=all' : `month=${currentMonthPkt}`;
      const res = await fetch(`/api/expenses/summary?${query}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | (ExpenseSummaryResponse & { error?: string })
        | null;
      if (!res.ok || !data) {
        setErrorMsg(data?.error ?? 'Failed to load expense analytics.');
        return;
      }
      setSummary(data);
    } catch {
      setErrorMsg('Network error while loading expense analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [period, currentMonthPkt]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const displayedCategories = useMemo(() => {
    const rows = summary?.categoryBreakdown ?? [];
    if (rows.length <= 6) return rows;
    const topSix = rows.slice(0, 6);
    const rest = rows.slice(6);
    const otherTotal = rest.reduce((acc, r) => acc + r.totalAmount, 0);
    const otherCount = rest.reduce((acc, r) => acc + r.count, 0);
    const otherPct = rest.reduce((acc, r) => acc + r.percentage, 0);
    return [
      ...topSix,
      {
        categoryId: 'other-aggregated',
        categoryName: 'Other',
        totalAmount: Math.round(otherTotal * 100) / 100,
        percentage: Math.round(otherPct * 100) / 100,
        count: otherCount,
      },
    ];
  }, [summary]);

  const remainingBudget = summary?.overall.remainingBudget ?? 0;
  const isBudgetLow = remainingBudget <= 0;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-6">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#000000] dark:text-white">
            Office Budget &amp; Expense Analytics
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Live office cash balance and breakdown of where the most budget is
            being spent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented Period Switcher */}
          <div
            role="tablist"
            aria-label="Expense analytics period"
            className="inline-flex p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={period === 'month'}
              onClick={() => setPeriod('month')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                period === 'month'
                  ? 'bg-white dark:bg-[#0A0A0A] text-[#000000] dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              This Month
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={period === 'all'}
              onClick={() => setPeriod('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                period === 'all'
                  ? 'bg-white dark:bg-[#0A0A0A] text-[#000000] dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              All Time
            </button>
          </div>

          <button
            type="button"
            onClick={onManageExpenses}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0023BC] hover:bg-[#001C99] rounded-lg transition-colors whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Manage Expenses</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white dark:bg-[#141414] border border-rose-200 dark:border-rose-800 rounded-md"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 4 KPI Metric Cards */}
      {isLoading && !summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 bg-neutral-100 dark:bg-[#141414] rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* 1. Remaining Office Budget */}
          <div className="bg-neutral-50/70 dark:bg-[#111111] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Remaining Office Budget
              </span>
              <Wallet
                className={`w-4 h-4 ${
                  isBudgetLow
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-[#B8F00F]'
                }`}
              />
            </div>
            <p
              className={`mt-2 text-2xl font-bold tabular-nums ${
                isBudgetLow
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-[#B8F00F]'
              }`}
            >
              {formatPkr(remainingBudget)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              {formatPkr(summary?.overall.totalRecharged ?? 0)} recharged −{' '}
              {formatPkr(summary?.overall.totalSpent ?? 0)} spent
            </p>
          </div>

          {/* 2. Budget Recharged */}
          <div className="bg-neutral-50/70 dark:bg-[#111111] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Budget Recharged
              </span>
              <ArrowUpRight className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
              {formatPkr(summary?.period.totalRecharged ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              {summary?.period.rechargeCount ?? 0}{' '}
              {(summary?.period.rechargeCount ?? 0) === 1
                ? 'recharge'
                : 'recharges'}{' '}
              ({period === 'all' ? 'All Time' : currentMonthPkt})
            </p>
          </div>

          {/* 3. Total Spent */}
          <div className="bg-neutral-50/70 dark:bg-[#111111] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Total Spent
              </span>
              <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
              {formatPkr(summary?.period.totalSpent ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              {summary?.period.expenseCount ?? 0}{' '}
              {(summary?.period.expenseCount ?? 0) === 1
                ? 'expense entry'
                : 'expense entries'}{' '}
              ({period === 'all' ? 'All Time' : currentMonthPkt})
            </p>
          </div>

          {/* 4. Most Budget Used On (Top Expense) */}
          <div className="bg-neutral-50/70 dark:bg-[#111111] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Most Budget Used On
              </span>
              <PieChart className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            </div>
            {summary?.topCategory ? (
              <>
                <p className="mt-2 text-xl font-bold text-[#000000] dark:text-white truncate">
                  {summary.topCategory.categoryName}
                </p>
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {formatPkr(summary.topCategory.totalAmount)} ·{' '}
                  {summary.topCategory.percentage}% of spending
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-xl font-bold text-neutral-400 dark:text-neutral-500">
                  No expenses yet
                </p>
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Log expenses to see top category
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Top Spending Categories Breakdown */}
      <div className="pt-2 border-t border-neutral-100 dark:border-[#1E1E1E] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#000000] dark:text-white">
            Top Spending Categories
          </h3>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {period === 'all' ? 'All Time' : `Month: ${currentMonthPkt}`}
          </span>
        </div>

        {displayedCategories.length === 0 ? (
          <div className="py-6 text-center border border-dashed border-neutral-200 dark:border-[#222222] rounded-xl space-y-2.5">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              No expenses have been logged for{' '}
              {period === 'all' ? 'any period' : currentMonthPkt}.
            </p>
            <button
              type="button"
              onClick={onManageExpenses}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#B8F00F] bg-[#0023BC]/10 dark:bg-[#B8F00F]/15 rounded-lg hover:opacity-85 transition-opacity"
            >
              <span>Open Daily Expenses</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedCategories.map((cat, index) => (
              <div key={cat.categoryId} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[#000000] dark:text-white truncate">
                      {cat.categoryName}
                    </span>
                    {index === 0 && (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded-full bg-[#B8F00F] text-[#000000] shrink-0">
                        Highest Spend
                      </span>
                    )}
                    <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                      ({cat.count} {cat.count === 1 ? 'entry' : 'entries'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="font-semibold text-[#000000] dark:text-white">
                      {formatPkr(cat.totalAmount)}
                    </span>
                    <span className="w-12 text-right font-mono text-neutral-500 dark:text-neutral-400">
                      {cat.percentage}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-[#161616] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      index === 0
                        ? 'bg-[#0023BC] dark:bg-[#B8F00F]'
                        : 'bg-[#0023BC]/65 dark:bg-[#B8F00F]/60'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(2, cat.percentage))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
