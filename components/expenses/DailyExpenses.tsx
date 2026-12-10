'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Edit3,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  BudgetRecharge,
  DailyExpense,
  ExpenseCategory,
  ExpenseSummaryResponse,
} from '@/types';
import { formatCurrency, formatDisplayDate } from '@/lib/timeUtils';

function getKarachiToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatPkr(amount: number): string {
  return `PKR ${formatCurrency(Math.round(amount))}`;
}

export default function DailyExpenses() {
  const { currentUser } = useApp();

  const todayPkt = useMemo(() => getKarachiToday(), []);
  const currentMonthPkt = useMemo(() => todayPkt.slice(0, 7), [todayPkt]);

  const [monthFilter, setMonthFilter] = useState<string>(currentMonthPkt);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [activeLedgerTab, setActiveLedgerTab] = useState<
    'expenses' | 'recharges'
  >('expenses');

  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<DailyExpense[]>([]);
  const [recharges, setRecharges] = useState<BudgetRecharge[]>([]);
  const [summary, setSummary] = useState<ExpenseSummaryResponse | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Inline delete confirmations
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<
    string | null
  >(null);
  const [confirmDeleteRechargeId, setConfirmDeleteRechargeId] = useState<
    string | null
  >(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  // Recharge Budget Modal
  const [rechargeModalOpen, setRechargeModalOpen] = useState(false);
  const [rechargeDate, setRechargeDate] = useState(todayPkt);
  const [rechargeAmount, setRechargeAmount] = useState('');
  const [rechargeNote, setRechargeNote] = useState('');
  const [rechargeError, setRechargeError] = useState('');
  const [isSavingRecharge, setIsSavingRecharge] = useState(false);

  // Add / Edit Expense Modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<DailyExpense | null>(
    null
  );
  const [expenseDate, setExpenseDate] = useState(todayPkt);
  const [expenseCategoryId, setExpenseCategoryId] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseError, setExpenseError] = useState('');
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  // Quick "+ New type" inline input inside Add/Edit Expense Modal
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatError, setQuickCatError] = useState('');
  const [isSavingQuickCat, setIsSavingQuickCat] = useState(false);

  // Manage Expense Types Modal
  const [typesModalOpen, setTypesModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typesError, setTypesError] = useState('');
  const [isSavingType, setIsSavingType] = useState(false);
  const [deletingTypeId, setDeletingTypeId] = useState<string | null>(null);

  const loadAllExpenseData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const monthQuery =
        monthFilter === 'all' ? '' : `month=${encodeURIComponent(monthFilter)}`;
      const summaryQuery = `month=${encodeURIComponent(monthFilter)}`;
      const expParams = new URLSearchParams();
      if (monthFilter !== 'all') expParams.set('month', monthFilter);
      if (categoryFilter !== 'all') expParams.set('categoryId', categoryFilter);
      const expQuery = expParams.toString();

      const [catRes, sumRes, expRes, recRes] = await Promise.all([
        fetch('/api/expenses/categories', {
          cache: 'no-store',
          credentials: 'include',
        }),
        fetch(`/api/expenses/summary?${summaryQuery}`, {
          cache: 'no-store',
          credentials: 'include',
        }),
        fetch(`/api/expenses${expQuery ? `?${expQuery}` : ''}`, {
          cache: 'no-store',
          credentials: 'include',
        }),
        fetch(`/api/expenses/recharges${monthQuery ? `?${monthQuery}` : ''}`, {
          cache: 'no-store',
          credentials: 'include',
        }),
      ]);

      const [catData, sumData, expData, recData] = await Promise.all([
        catRes.json().catch(() => null),
        sumRes.json().catch(() => null),
        expRes.json().catch(() => null),
        recRes.json().catch(() => null),
      ]);

      if (!catRes.ok || !sumRes.ok || !expRes.ok || !recRes.ok) {
        setErrorMsg(
          catData?.error ||
            sumData?.error ||
            expData?.error ||
            recData?.error ||
            'Failed to load daily expense data.'
        );
        return;
      }

      setCategories(
        Array.isArray(catData?.categories) ? catData.categories : []
      );
      setSummary(sumData as ExpenseSummaryResponse);
      setExpenses(Array.isArray(expData?.expenses) ? expData.expenses : []);
      setRecharges(Array.isArray(recData?.recharges) ? recData.recharges : []);
    } catch {
      setErrorMsg('Network error while loading daily expenses.');
    } finally {
      setIsLoading(false);
    }
  }, [monthFilter, categoryFilter]);

  useEffect(() => {
    if (currentUser?.role === 'admin' || currentUser?.role === 'manager') {
      void loadAllExpenseData();
    }
  }, [currentUser?.role, loadAllExpenseData]);

  // Strict RBAC guard
  if (currentUser?.role !== 'admin' && currentUser?.role !== 'manager') {
    return null;
  }

  const openRechargeModal = () => {
    setRechargeDate(todayPkt);
    setRechargeAmount('');
    setRechargeNote('');
    setRechargeError('');
    setRechargeModalOpen(true);
  };

  const openAddExpenseModal = () => {
    setEditingExpense(null);
    setExpenseDate(todayPkt);
    setExpenseCategoryId(categories[0]?.id ?? '');
    setExpenseAmount('');
    setExpenseDescription('');
    setExpenseError('');
    setQuickCatOpen(false);
    setQuickCatName('');
    setQuickCatError('');
    setExpenseModalOpen(true);
  };

  const openEditExpenseModal = (item: DailyExpense) => {
    setEditingExpense(item);
    setExpenseDate(item.expenseDate);
    setExpenseCategoryId(item.categoryId);
    setExpenseAmount(String(item.amount));
    setExpenseDescription(item.description ?? '');
    setExpenseError('');
    setQuickCatOpen(false);
    setQuickCatName('');
    setQuickCatError('');
    setExpenseModalOpen(true);
  };

  const handleSaveRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingRecharge) return;
    setRechargeError('');

    const parsedAmount = Number(rechargeAmount);
    if (!rechargeDate) {
      setRechargeError('Recharge date is required.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setRechargeError('Amount must be greater than 0.');
      return;
    }

    setIsSavingRecharge(true);
    try {
      const res = await fetch('/api/expenses/recharges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          rechargeDate,
          amount: parsedAmount,
          note: rechargeNote.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setRechargeError(data?.error ?? 'Failed to record budget recharge.');
        return;
      }
      setRechargeModalOpen(false);
      await loadAllExpenseData();
    } catch {
      setRechargeError('Network error while saving budget recharge.');
    } finally {
      setIsSavingRecharge(false);
    }
  };

  const handleQuickCreateCategory = async () => {
    if (isSavingQuickCat) return;
    const trimmed = quickCatName.trim();
    if (!trimmed) {
      setQuickCatError('Enter a category name.');
      return;
    }
    setQuickCatError('');
    setIsSavingQuickCat(true);
    try {
      const res = await fetch('/api/expenses/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as {
        category?: ExpenseCategory;
        error?: string;
      } | null;
      if (!res.ok || !data?.category) {
        setQuickCatError(data?.error ?? 'Failed to create expense type.');
        return;
      }
      setCategories((prev) =>
        [...prev, data.category!].sort((a, b) => a.name.localeCompare(b.name))
      );
      setExpenseCategoryId(data.category.id);
      setQuickCatName('');
      setQuickCatOpen(false);
    } catch {
      setQuickCatError('Network error while creating expense type.');
    } finally {
      setIsSavingQuickCat(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingExpense) return;
    setExpenseError('');

    const parsedAmount = Number(expenseAmount);
    if (!expenseDate) {
      setExpenseError('Expense date is required.');
      return;
    }
    if (!expenseCategoryId) {
      setExpenseError('Please select an expense type.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setExpenseError('Amount must be greater than 0.');
      return;
    }

    setIsSavingExpense(true);
    try {
      const url = editingExpense
        ? `/api/expenses/${editingExpense.id}`
        : '/api/expenses';
      const method = editingExpense ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          expenseDate,
          categoryId: expenseCategoryId,
          amount: parsedAmount,
          description: expenseDescription.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setExpenseError(data?.error ?? 'Failed to save expense.');
        return;
      }
      setExpenseModalOpen(false);
      setEditingExpense(null);
      await loadAllExpenseData();
    } catch {
      setExpenseError('Network error while saving expense.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (busyDeleteId) return;
    setBusyDeleteId(id);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/expenses/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.error ?? 'Failed to delete expense.');
        return;
      }
      setConfirmDeleteExpenseId(null);
      await loadAllExpenseData();
    } catch {
      setErrorMsg('Network error while deleting expense.');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleDeleteRecharge = async (id: string) => {
    if (busyDeleteId) return;
    setBusyDeleteId(id);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/expenses/recharges/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.error ?? 'Failed to delete budget recharge.');
        return;
      }
      setConfirmDeleteRechargeId(null);
      await loadAllExpenseData();
    } catch {
      setErrorMsg('Network error while deleting budget recharge.');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingType) return;
    const trimmed = newTypeName.trim();
    if (!trimmed) {
      setTypesError('Please enter an expense type name.');
      return;
    }
    setTypesError('');
    setIsSavingType(true);
    try {
      const res = await fetch('/api/expenses/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as {
        category?: ExpenseCategory;
        error?: string;
      } | null;
      if (!res.ok || !data?.category) {
        setTypesError(data?.error ?? 'Failed to create expense type.');
        return;
      }
      setNewTypeName('');
      await loadAllExpenseData();
    } catch {
      setTypesError('Network error while creating expense type.');
    } finally {
      setIsSavingType(false);
    }
  };

  const handleDeleteCategory = async (cat: ExpenseCategory) => {
    if (deletingTypeId) return;
    setTypesError('');
    setDeletingTypeId(cat.id);
    try {
      const res = await fetch(`/api/expenses/categories/${cat.id}`, {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setTypesError(data?.error ?? 'Failed to delete expense type.');
        return;
      }
      await loadAllExpenseData();
    } catch {
      setTypesError('Network error while deleting expense type.');
    } finally {
      setDeletingTypeId(null);
    }
  };

  const remainingBudget = summary?.overall.remainingBudget ?? 0;
  const isBudgetLow = remainingBudget <= 0;
  const periodLabel = monthFilter === 'all' ? 'All Time' : monthFilter;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            Daily Expenses &amp; Office Budget
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Track office budget recharges, daily spending by category, and
            remaining cash balance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month / All Time Filter */}
          <div className="inline-flex items-center gap-1.5 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-lg p-1">
            <Calendar className="w-3.5 h-3.5 text-neutral-400 ml-1.5 shrink-0" />
            <input
              type="month"
              aria-label="Filter by month"
              value={monthFilter === 'all' ? currentMonthPkt : monthFilter}
              onChange={(e) => {
                if (e.target.value) setMonthFilter(e.target.value);
              }}
              className="px-2 py-1 text-xs font-medium bg-transparent text-[#000000] dark:text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                setMonthFilter((prev) =>
                  prev === 'all' ? currentMonthPkt : 'all'
                )
              }
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                monthFilter === 'all'
                  ? 'bg-[#0023BC] text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-[#161616]'
              }`}
            >
              All Time
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setTypesError('');
              setNewTypeName('');
              setTypesModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#141414] transition-colors whitespace-nowrap"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Expense Types</span>
          </button>

          <button
            type="button"
            onClick={openRechargeModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#000000] bg-[#B8F00F] hover:bg-[#A7DB0D] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Recharge Budget</span>
          </button>

          <button
            type="button"
            onClick={openAddExpenseModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0023BC] hover:bg-[#001C99] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Add Expense</span>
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
            onClick={() => void loadAllExpenseData()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-white dark:bg-[#141414] border border-rose-200 dark:border-rose-800 rounded-md"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 4 Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Remaining Office Budget */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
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
            {isLoading && !summary ? '—' : formatPkr(remainingBudget)}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            All-time balance (Recharged − Spent)
          </p>
        </div>

        {/* Card 2: Budget Recharged */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Budget Recharged ({periodLabel})
            </span>
            <ArrowUpRight className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
            {isLoading && !summary
              ? '—'
              : formatPkr(summary?.period.totalRecharged ?? 0)}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            All-time total: {formatPkr(summary?.overall.totalRecharged ?? 0)}
          </p>
        </div>

        {/* Card 3: Total Spent */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Total Spent ({periodLabel})
            </span>
            <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
            {isLoading && !summary
              ? '—'
              : formatPkr(summary?.period.totalSpent ?? 0)}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {summary?.period.expenseCount ?? 0}{' '}
            {(summary?.period.expenseCount ?? 0) === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        {/* Card 4: Top Expense Category */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Top Expense Category
            </span>
            <PieChart className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
          </div>
          {summary?.topCategory ? (
            <>
              <p className="mt-2 text-xl font-bold text-[#000000] dark:text-white truncate">
                {summary.topCategory.categoryName}
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                {formatPkr(summary.topCategory.totalAmount)} ·{' '}
                {summary.topCategory.percentage}% of spending
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-xl font-bold text-neutral-400 dark:text-neutral-500">
                No expenses yet
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Add an expense to see breakdown
              </p>
            </>
          )}
        </div>
      </div>

      {/* Category Spending Breakdown */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Spending Breakdown by Category
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Sorted highest to lowest for {periodLabel}
            </p>
          </div>
        </div>

        {!summary || summary.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-neutral-500 dark:text-neutral-400 py-4">
            No spending recorded for {periodLabel}.
          </p>
        ) : (
          <div className="space-y-3">
            {summary.categoryBreakdown.map((row) => (
              <div key={row.categoryId} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[#000000] dark:text-white truncate">
                      {row.categoryName}
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                      ({row.count} {row.count === 1 ? 'entry' : 'entries'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="font-semibold text-[#000000] dark:text-white">
                      {formatPkr(row.totalAmount)}
                    </span>
                    <span className="w-12 text-right font-mono text-neutral-500 dark:text-neutral-400">
                      {row.percentage}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-[#161616] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0023BC] dark:bg-[#B8F00F] rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(2, row.percentage))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Dual-Tab Transaction Ledger */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Expense ledger tabs"
            className="inline-flex p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeLedgerTab === 'expenses'}
              onClick={() => setActiveLedgerTab('expenses')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeLedgerTab === 'expenses'
                  ? 'bg-white dark:bg-[#0A0A0A] text-[#000000] dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Daily Expenses ({expenses.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeLedgerTab === 'recharges'}
              onClick={() => setActiveLedgerTab('recharges')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeLedgerTab === 'recharges'
                  ? 'bg-white dark:bg-[#0A0A0A] text-[#000000] dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Budget Recharges ({recharges.length})</span>
            </button>
          </div>

          {activeLedgerTab === 'expenses' && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="expense-category-filter"
                className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap"
              >
                Category:
              </label>
              <select
                id="expense-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-200 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeLedgerTab === 'expenses' ? (
          expenses.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                No daily expenses found
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Click &ldquo;+ Add Expense&rdquo; to record your first office
                expense.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-[#222222] text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 bg-neutral-50/60 dark:bg-[#0D0D0D]">
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4">Expense Type</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Added By</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                  {expenses.map((item) => {
                    const isConfirming = confirmDeleteExpenseId === item.id;
                    const isBusy = busyDeleteId === item.id;
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-neutral-50/70 dark:hover:bg-[#111111]"
                      >
                        <td className="py-3.5 px-6 text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap tabular-nums">
                          {formatDisplayDate(item.expenseDate)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-full bg-[#0023BC]/10 text-[#0023BC] dark:bg-[#B8F00F]/15 dark:text-[#B8F00F]">
                            {item.categoryName}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300 max-w-xs truncate">
                          {item.description || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                          {item.createdByName}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[#000000] dark:text-white whitespace-nowrap tabular-nums">
                          {formatPkr(item.amount)}
                        </td>
                        <td className="py-3.5 px-6 text-right whitespace-nowrap">
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteExpense(item.id)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md disabled:opacity-50"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteExpenseId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#1A1A1A] rounded-md"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditExpenseModal(item)}
                                aria-label="Edit expense"
                                className="p-1.5 text-neutral-400 hover:text-[#0023BC] dark:hover:text-[#B8F00F] hover:bg-neutral-100 dark:hover:bg-[#1A1A1A] rounded-md transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteExpenseId(item.id)
                                }
                                aria-label="Delete expense"
                                className="p-1.5 text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : recharges.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              No budget recharges found
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Click &ldquo;+ Recharge Budget&rdquo; to add funds to the office
              cash budget.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 bg-neutral-50/60 dark:bg-[#0D0D0D]">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4">Added By</th>
                  <th className="py-3 px-4 text-right">Recharged Amount</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {recharges.map((rec) => {
                  const isConfirming = confirmDeleteRechargeId === rec.id;
                  const isBusy = busyDeleteId === rec.id;
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-neutral-50/70 dark:hover:bg-[#111111]"
                    >
                      <td className="py-3.5 px-6 text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap tabular-nums">
                        {formatDisplayDate(rec.rechargeDate)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300">
                        {rec.note || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        {rec.createdByName}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-emerald-700 dark:text-[#B8F00F] whitespace-nowrap tabular-nums">
                        + {formatPkr(rec.amount)}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteRecharge(rec.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteRechargeId(null)}
                              className="px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#1A1A1A] rounded-md"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRechargeId(rec.id)}
                            aria-label="Delete recharge"
                            className="p-1.5 text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal 1: Recharge Budget */}
      {rechargeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recharge-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="recharge-modal-title"
                  className="text-base font-bold text-[#000000] dark:text-white"
                >
                  Recharge Office Budget
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Add funds to the shared office cash budget.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSavingRecharge && setRechargeModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecharge} className="space-y-4">
              {rechargeError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
                >
                  {rechargeError}
                </div>
              )}

              <div>
                <label
                  htmlFor="recharge-date"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Date
                </label>
                <input
                  id="recharge-date"
                  type="date"
                  value={rechargeDate}
                  onChange={(e) => setRechargeDate(e.target.value)}
                  disabled={isSavingRecharge}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <label
                  htmlFor="recharge-amount"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Amount (PKR)
                </label>
                <input
                  id="recharge-amount"
                  type="number"
                  min="1"
                  step="any"
                  value={rechargeAmount}
                  onChange={(e) => setRechargeAmount(e.target.value)}
                  placeholder="e.g. 50000"
                  disabled={isSavingRecharge}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <label
                  htmlFor="recharge-note"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Note (optional)
                </label>
                <input
                  id="recharge-note"
                  type="text"
                  value={rechargeNote}
                  onChange={(e) => setRechargeNote(e.target.value)}
                  placeholder="e.g. Weekly office cash from Admin"
                  disabled={isSavingRecharge}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRechargeModalOpen(false)}
                  disabled={isSavingRecharge}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#161616] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingRecharge}
                  className="px-4 py-2 text-xs font-semibold text-[#000000] bg-[#B8F00F] hover:bg-[#A7DB0D] rounded-lg disabled:opacity-60"
                >
                  {isSavingRecharge ? 'Saving...' : 'Save Recharge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add / Edit Expense */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="expense-modal-title"
                  className="text-base font-bold text-[#000000] dark:text-white"
                >
                  {editingExpense ? 'Edit Expense' : 'Add Daily Expense'}
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Record office spending against the active budget.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSavingExpense && setExpenseModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-4">
              {expenseError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
                >
                  {expenseError}
                </div>
              )}

              <div>
                <label
                  htmlFor="expense-date"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Date
                </label>
                <input
                  id="expense-date"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  disabled={isSavingExpense}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="expense-category"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Expense Type
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCatOpen((prev) => !prev);
                      setQuickCatError('');
                    }}
                    className="text-[11px] font-semibold text-[#0023BC] dark:text-[#B8F00F] hover:underline"
                  >
                    {quickCatOpen ? 'Cancel' : '+ New type'}
                  </button>
                </div>

                {quickCatOpen && (
                  <div className="mb-2 p-2.5 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#262626] rounded-lg space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={quickCatName}
                        onChange={(e) => setQuickCatName(e.target.value)}
                        placeholder="e.g. Generator Fuel"
                        disabled={isSavingQuickCat}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleQuickCreateCategory()}
                        disabled={isSavingQuickCat}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-md disabled:opacity-60"
                      >
                        {isSavingQuickCat ? '...' : 'Add'}
                      </button>
                    </div>
                    {quickCatError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {quickCatError}
                      </p>
                    )}
                  </div>
                )}

                <select
                  id="expense-category"
                  value={expenseCategoryId}
                  onChange={(e) => setExpenseCategoryId(e.target.value)}
                  disabled={isSavingExpense}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                >
                  <option value="">Select expense type...</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="expense-amount"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Amount (PKR)
                </label>
                <input
                  id="expense-amount"
                  type="number"
                  min="1"
                  step="any"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="e.g. 2500"
                  disabled={isSavingExpense}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <label
                  htmlFor="expense-description"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Description (optional)
                </label>
                <input
                  id="expense-description"
                  type="text"
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  placeholder="e.g. K-Electric bill, Team lunch"
                  disabled={isSavingExpense}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  disabled={isSavingExpense}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#161616] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingExpense}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] hover:bg-[#001C99] rounded-lg disabled:opacity-60"
                >
                  {isSavingExpense
                    ? 'Saving...'
                    : editingExpense
                      ? 'Save Changes'
                      : 'Add Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Manage Expense Types */}
      {typesModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="types-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="types-modal-title"
                  className="text-base font-bold text-[#000000] dark:text-white"
                >
                  Manage Expense Types
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Add custom categories or remove unused types.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTypesModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {typesError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
              >
                {typesError}
              </div>
            )}

            <form
              onSubmit={handleCreateCategory}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="e.g. Transport, Generator Fuel"
                disabled={isSavingType}
                className="flex-1 px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <button
                type="submit"
                disabled={isSavingType}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] hover:bg-[#001C99] rounded-lg disabled:opacity-60 whitespace-nowrap"
              >
                {isSavingType ? 'Adding...' : 'Add Type'}
              </button>
            </form>

            <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 dark:divide-[#1E1E1E] border border-neutral-200 dark:border-[#222222] rounded-lg">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#000000] dark:text-white truncate">
                      {cat.name}
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {cat.usageCount}{' '}
                      {cat.usageCount === 1 ? 'expense' : 'expenses'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={cat.usageCount > 0 || deletingTypeId === cat.id}
                    onClick={() => void handleDeleteCategory(cat)}
                    title={
                      cat.usageCount > 0
                        ? 'Cannot delete category with existing expenses'
                        : `Delete ${cat.name}`
                    }
                    className="p-1.5 text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30 disabled:cursor-not-allowed rounded-md transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
