import { and, eq, sql } from 'drizzle-orm';
import { db, designations, users } from '@/db';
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
      return jsonNoStore({ error: 'Invalid designation identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(designations)
      .where(eq(designations.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Designation not found.' }, 404);
    }

    const [usage] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(
        and(
          eq(users.role, 'employee'),
          sql`lower(trim(${users.designation})) = ${existing.name
            .trim()
            .toLowerCase()}`
        )
      );

    const assignedCount = usage?.count ?? 0;
    if (assignedCount > 0) {
      return jsonNoStore(
        {
          error: `Cannot delete "${existing.name}" because it is assigned to ${assignedCount} employee${assignedCount === 1 ? '' : 's'}. Reassign them first.`,
        },
        409
      );
    }

    const [deleted] = await db
      .delete(designations)
      .where(eq(designations.id, id))
      .returning({ id: designations.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Designation not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id }, 200);
  } catch (err) {
    console.error('[DELETE /api/designations/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete designation: ${err.message}`
            : 'Failed to delete designation.',
      },
      500
    );
  }
}
