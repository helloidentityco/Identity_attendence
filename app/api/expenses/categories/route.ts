import { asc, sql } from 'drizzle-orm';
import { dailyExpenses, db, expenseCategories } from '@/db';
import { ensureExpenseCategoriesSeeded } from '@/lib/expenseSeed';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireExpenseAccess(request);
    if (auth.response) return auth.response;

    await ensureExpenseCategoriesSeeded();

    const [categories, usageRows] = await Promise.all([
      db
        .select()
        .from(expenseCategories)
        .orderBy(asc(expenseCategories.name)),
      db
        .select({
          categoryId: dailyExpenses.categoryId,
          usageCount: sql<number>`count(*)::int`,
        })
        .from(dailyExpenses)
        .groupBy(dailyExpenses.categoryId),
    ]);

    const usageMap = new Map(
      usageRows.map((r) => [r.categoryId, Number(r.usageCount) || 0])
    );

    return jsonNoStore({
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt.toISOString(),
        usageCount: usageMap.get(c.id) ?? 0,
      })),
    });
  } catch (err) {
    console.error('[GET /api/expenses/categories] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load expense categories: ${err.message}`
            : 'Failed to load expense categories.',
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
      name?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return jsonNoStore({ error: 'Category name is required.' }, 400);
    }

    const [existing] = await db
      .select({ id: expenseCategories.id })
      .from(expenseCategories)
      .where(sql`lower(${expenseCategories.name}) = lower(${name})`)
      .limit(1);

    if (existing) {
      return jsonNoStore(
        { error: `Expense category "${name}" already exists.` },
        409
      );
    }

    const [created] = await db
      .insert(expenseCategories)
      .values({
        name,
        createdBy: actor.id,
      })
      .returning();

    return jsonNoStore(
      {
        category: {
          id: created.id,
          name: created.name,
          createdAt: created.createdAt.toISOString(),
          usageCount: 0,
        },
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/expenses/categories] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to create expense category: ${err.message}`
            : 'Failed to create expense category.',
      },
      500
    );
  }
}
