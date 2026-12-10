import { and, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { dailyExpenses, db, expenseCategories, users } from '@/db';
import {
  isValidIsoDate,
  isValidUuid,
  isValidYearMonth,
} from '@/lib/dbMappers';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireExpenseAccess(request);
    if (auth.response) return auth.response;

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month')?.trim();
    const categoryIdParam = url.searchParams.get('categoryId')?.trim();

    const conditions: SQL[] = [];

    if (monthParam) {
      if (!isValidYearMonth(monthParam)) {
        return jsonNoStore(
          { error: 'month query parameter must use YYYY-MM format.' },
          400
        );
      }
      const [y, m] = monthParam.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const startIso = `${monthParam}-01`;
      const endIso = `${monthParam}-${String(lastDay).padStart(2, '0')}`;
      conditions.push(gte(dailyExpenses.expenseDate, startIso));
      conditions.push(lte(dailyExpenses.expenseDate, endIso));
    }

    if (categoryIdParam) {
      if (!isValidUuid(categoryIdParam)) {
        return jsonNoStore({ error: 'Invalid categoryId filter.' }, 400);
      }
      conditions.push(eq(dailyExpenses.categoryId, categoryIdParam));
    }

    const baseQuery = db
      .select({
        id: dailyExpenses.id,
        expenseDate: dailyExpenses.expenseDate,
        categoryId: dailyExpenses.categoryId,
        categoryName: expenseCategories.name,
        amount: dailyExpenses.amount,
        description: dailyExpenses.description,
        createdBy: dailyExpenses.createdBy,
        createdByName: users.name,
        createdAt: dailyExpenses.createdAt,
        updatedAt: dailyExpenses.updatedAt,
      })
      .from(dailyExpenses)
      .innerJoin(
        expenseCategories,
        eq(dailyExpenses.categoryId, expenseCategories.id)
      )
      .leftJoin(users, eq(dailyExpenses.createdBy, users.id));

    const rows =
      conditions.length > 0
        ? await baseQuery
            .where(and(...conditions))
            .orderBy(
              desc(dailyExpenses.expenseDate),
              desc(dailyExpenses.createdAt)
            )
        : await baseQuery.orderBy(
            desc(dailyExpenses.expenseDate),
            desc(dailyExpenses.createdAt)
          );

    return jsonNoStore({
      expenses: rows.map((r) => ({
        id: r.id,
        expenseDate: r.expenseDate,
        categoryId: r.categoryId,
        categoryName: r.categoryName,
        amount: Number(r.amount) || 0,
        description: r.description ?? undefined,
        createdBy: r.createdBy ?? null,
        createdByName: r.createdByName ?? 'System',
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[GET /api/expenses] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load daily expenses: ${err.message}`
            : 'Failed to load daily expenses.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireExpenseAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const body = (await request.json().catch(() => null)) as {
      expenseDate?: unknown;
      categoryId?: unknown;
      amount?: unknown;
      description?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const expenseDate =
      typeof body.expenseDate === 'string' ? body.expenseDate.trim() : '';
    const categoryId =
      typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
    const rawAmount = Number(body.amount);
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim()
        : null;

    if (!isValidIsoDate(expenseDate)) {
      return jsonNoStore(
        { error: 'expenseDate must use YYYY-MM-DD format.' },
        400
      );
    }
    if (!isValidUuid(categoryId)) {
      return jsonNoStore({ error: 'Valid categoryId is required.' }, 400);
    }
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      return jsonNoStore(
        { error: 'amount must be a positive number greater than 0.' },
        400
      );
    }

    const [cat] = await db
      .select({ id: expenseCategories.id, name: expenseCategories.name })
      .from(expenseCategories)
      .where(eq(expenseCategories.id, categoryId))
      .limit(1);

    if (!cat) {
      return jsonNoStore({ error: 'Expense category not found.' }, 404);
    }

    const [created] = await db
      .insert(dailyExpenses)
      .values({
        expenseDate,
        categoryId: cat.id,
        amount: rawAmount.toFixed(2),
        description,
        createdBy: actor.id,
      })
      .returning();

    return jsonNoStore(
      {
        expense: {
          id: created.id,
          expenseDate: created.expenseDate,
          categoryId: created.categoryId,
          categoryName: cat.name,
          amount: Number(created.amount) || 0,
          description: created.description ?? undefined,
          createdBy: created.createdBy ?? null,
          createdByName: actor.name,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/expenses] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to create daily expense: ${err.message}`
            : 'Failed to create daily expense.',
      },
      500
    );
  }
}
