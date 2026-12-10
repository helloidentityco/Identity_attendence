import { eq } from 'drizzle-orm';
import { budgetRecharges, db } from '@/db';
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
      return jsonNoStore({ error: 'Invalid recharge identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(budgetRecharges)
      .where(eq(budgetRecharges.id, id))
      .returning({ id: budgetRecharges.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Budget recharge record not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/expenses/recharges/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete budget recharge: ${err.message}`
            : 'Failed to delete budget recharge.',
      },
      500
    );
  }
}
