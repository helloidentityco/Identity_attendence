import { eq } from 'drizzle-orm';
import { dailyExpenses, db, expenseCategories, users } from '@/db';
import { isValidIsoDate, isValidUuid } from '@/lib/dbMappers';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireExpenseAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid expense identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(dailyExpenses)
      .where(eq(dailyExpenses.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Expense record not found.' }, 404);
    }

    const body = (await request.json().catch(() => null)) as {
      expenseDate?: unknown;
      categoryId?: unknown;
      amount?: unknown;
      description?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    let nextDate = existing.expenseDate;
    if (body.expenseDate !== undefined) {
      const candidate =
        typeof body.expenseDate === 'string' ? body.expenseDate.trim() : '';
      if (!isValidIsoDate(candidate)) {
        return jsonNoStore(
          { error: 'expenseDate must use YYYY-MM-DD format.' },
          400
        );
      }
      nextDate = candidate;
    }

    let nextCategoryId = existing.categoryId;
    if (body.categoryId !== undefined) {
      const candidate =
        typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
      if (!isValidUuid(candidate)) {
        return jsonNoStore({ error: 'Valid categoryId is required.' }, 400);
      }
      const [cat] = await db
        .select({ id: expenseCategories.id })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, candidate))
        .limit(1);
      if (!cat) {
        return jsonNoStore({ error: 'Expense category not found.' }, 404);
      }
      nextCategoryId = cat.id;
    }

    let nextAmount = existing.amount;
    if (body.amount !== undefined) {
      const parsed = Number(body.amount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return jsonNoStore(
          { error: 'amount must be a positive number greater than 0.' },
          400
        );
      }
      nextAmount = parsed.toFixed(2);
    }

    const nextDescription =
      body.description === undefined
        ? existing.description
        : typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null;

    const [updated] = await db
      .update(dailyExpenses)
      .set({
        expenseDate: nextDate,
        categoryId: nextCategoryId,
        amount: nextAmount,
        description: nextDescription,
        updatedAt: new Date(),
      })
      .where(eq(dailyExpenses.id, id))
      .returning();

    const [[cat], [creator]] = await Promise.all([
      db
        .select({ name: expenseCategories.name })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, updated.categoryId))
        .limit(1),
      updated.createdBy
        ? db
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, updated.createdBy))
            .limit(1)
        : Promise.resolve([]),
    ]);

    return jsonNoStore({
      expense: {
        id: updated.id,
        expenseDate: updated.expenseDate,
        categoryId: updated.categoryId,
        categoryName: cat?.name ?? 'Unknown',
        amount: Number(updated.amount) || 0,
        description: updated.description ?? undefined,
        createdBy: updated.createdBy ?? null,
        createdByName: creator?.name ?? 'System',
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/expenses/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update daily expense: ${err.message}`
            : 'Failed to update daily expense.',
      },
      500
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireExpenseAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid expense identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(dailyExpenses)
      .where(eq(dailyExpenses.id, id))
      .returning({ id: dailyExpenses.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Expense record not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/expenses/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete daily expense: ${err.message}`
            : 'Failed to delete daily expense.',
      },
      500
    );
  }
}
