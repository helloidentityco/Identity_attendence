import { eq } from 'drizzle-orm';
import { dailyExpenses, db, expenseCategories } from '@/db';
import { isValidUuid } from '@/lib/dbMappers';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireExpenseAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid category identifier.' }, 400);
    }

    const [used] = await db
      .select({ id: dailyExpenses.id })
      .from(dailyExpenses)
      .where(eq(dailyExpenses.categoryId, id))
      .limit(1);

    if (used) {
      return jsonNoStore(
        {
          error:
            'Cannot delete category because it is referenced by existing daily expense records.',
        },
        409
      );
    }

    const [deleted] = await db
      .delete(expenseCategories)
      .where(eq(expenseCategories.id, id))
      .returning({ id: expenseCategories.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Expense category not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/expenses/categories/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete expense category: ${err.message}`
            : 'Failed to delete expense category.',
      },
      500
    );
  }
}
