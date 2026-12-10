import { eq } from 'drizzle-orm';
import { companyOffDays, db } from '@/db';
import { isValidUuid } from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid off-day identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(companyOffDays)
      .where(eq(companyOffDays.id, id))
      .returning({ id: companyOffDays.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Company off-day not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/off-days/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete company off-day: ${err.message}`
            : 'Failed to delete company off-day.',
      },
      500
    );
  }
}
