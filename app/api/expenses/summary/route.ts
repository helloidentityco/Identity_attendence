import { and, eq, gte, lte, sql } from 'drizzle-orm';
import {
  budgetRecharges,
  dailyExpenses,
  db,
  expenseCategories,
} from '@/db';
import { getKarachiTodayIso, isValidYearMonth } from '@/lib/dbMappers';
import { ensureExpenseCategoriesSeeded } from '@/lib/expenseSeed';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function GET(request: Request) {
  try {
    const auth = await requireExpenseAccess(request);
    if (auth.response) return auth.response;

    await ensureExpenseCategoriesSeeded();

    const url = new URL(request.url);
    const rawMonth = url.searchParams.get('month')?.trim();
    const isAll = rawMonth === 'all';
    const month = isAll ? 'all' : rawMonth || getKarachiTodayIso().slice(0, 7);

    if (!isAll && !isValidYearMonth(month)) {
      return jsonNoStore(
        { error: 'month query parameter must be YYYY-MM or "all".' },
        400
      );
    }

    const [overallRechargesAgg, overallExpensesAgg] = await Promise.all([
      db
        .select({
          total: sql<string>`coalesce(sum(${budgetRecharges.amount}), 0)`,
          count: sql<number>`count(*)::int`,
        })
        .from(budgetRecharges),
      db
        .select({
          total: sql<string>`coalesce(sum(${dailyExpenses.amount}), 0)`,
          count: sql<number>`count(*)::int`,
        })
        .from(dailyExpenses),
    ]);

    const overallTotalRecharged = round2(
      Number(overallRechargesAgg[0]?.total ?? 0) || 0
    );
    const overallTotalSpent = round2(
      Number(overallExpensesAgg[0]?.total ?? 0) || 0
    );
    const remainingBudget = round2(overallTotalRecharged - overallTotalSpent);

    let periodTotalRecharged = overallTotalRecharged;
    let periodRechargeCount = Number(overallRechargesAgg[0]?.count ?? 0) || 0;
    let periodTotalSpent = overallTotalSpent;
    let periodExpenseCount = Number(overallExpensesAgg[0]?.count ?? 0) || 0;
    let categoryRows: {
      categoryId: string;
      categoryName: string;
      totalAmount: string;
      count: number;
    }[];

    if (isAll) {
      categoryRows = await db
        .select({
          categoryId: dailyExpenses.categoryId,
          categoryName: expenseCategories.name,
          totalAmount: sql<string>`coalesce(sum(${dailyExpenses.amount}), 0)`,
          count: sql<number>`count(*)::int`,
        })
        .from(dailyExpenses)
        .innerJoin(
          expenseCategories,
          eq(dailyExpenses.categoryId, expenseCategories.id)
        )
        .groupBy(dailyExpenses.categoryId, expenseCategories.name);
    } else {
      const [y, m] = month.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const startIso = `${month}-01`;
      const endIso = `${month}-${String(lastDay).padStart(2, '0')}`;

      const [periodRechargesAgg, periodExpensesAgg, periodCatRows] =
        await Promise.all([
          db
            .select({
              total: sql<string>`coalesce(sum(${budgetRecharges.amount}), 0)`,
              count: sql<number>`count(*)::int`,
            })
            .from(budgetRecharges)
            .where(
              and(
                gte(budgetRecharges.rechargeDate, startIso),
                lte(budgetRecharges.rechargeDate, endIso)
              )
            ),
          db
            .select({
              total: sql<string>`coalesce(sum(${dailyExpenses.amount}), 0)`,
              count: sql<number>`count(*)::int`,
            })
            .from(dailyExpenses)
            .where(
              and(
                gte(dailyExpenses.expenseDate, startIso),
                lte(dailyExpenses.expenseDate, endIso)
              )
            ),
          db
            .select({
              categoryId: dailyExpenses.categoryId,
              categoryName: expenseCategories.name,
              totalAmount: sql<string>`coalesce(sum(${dailyExpenses.amount}), 0)`,
              count: sql<number>`count(*)::int`,
            })
            .from(dailyExpenses)
            .innerJoin(
              expenseCategories,
              eq(dailyExpenses.categoryId, expenseCategories.id)
            )
            .where(
              and(
                gte(dailyExpenses.expenseDate, startIso),
                lte(dailyExpenses.expenseDate, endIso)
              )
            )
            .groupBy(dailyExpenses.categoryId, expenseCategories.name),
        ]);

      periodTotalRecharged = round2(
        Number(periodRechargesAgg[0]?.total ?? 0) || 0
      );
      periodRechargeCount = Number(periodRechargesAgg[0]?.count ?? 0) || 0;
      periodTotalSpent = round2(
        Number(periodExpensesAgg[0]?.total ?? 0) || 0
      );
      periodExpenseCount = Number(periodExpensesAgg[0]?.count ?? 0) || 0;
      categoryRows = periodCatRows;
    }

    const categoryBreakdown = categoryRows
      .map((row) => {
        const totalAmount = round2(Number(row.totalAmount) || 0);
        const percentage =
          periodTotalSpent > 0
            ? round2((totalAmount / periodTotalSpent) * 100)
            : 0;
        return {
          categoryId: row.categoryId,
          categoryName: row.categoryName,
          totalAmount,
          percentage,
          count: Number(row.count) || 0,
        };
      })
      .sort((a, b) => b.totalAmount - a.totalAmount);

    const topCategory = categoryBreakdown[0] ?? null;

    return jsonNoStore({
      overall: {
        totalRecharged: overallTotalRecharged,
        totalSpent: overallTotalSpent,
        remainingBudget,
      },
      period: {
        month,
        totalRecharged: periodTotalRecharged,
        totalSpent: periodTotalSpent,
        netChange: round2(periodTotalRecharged - periodTotalSpent),
        expenseCount: periodExpenseCount,
        rechargeCount: periodRechargeCount,
      },
      topCategory,
      categoryBreakdown,
    });
  } catch (err) {
    console.error('[GET /api/expenses/summary] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to compute expense summary: ${err.message}`
            : 'Failed to compute expense summary.',
      },
      500
    );
  }
}
