import bcrypt from 'bcryptjs';
import { and, eq, ne } from 'drizzle-orm';
import { db, users } from '@/db';
import { isValidUuid } from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

const BCRYPT_ROUNDS = 12;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid manager identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'manager')))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Manager account not found.' }, 404);
    }

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      isActive?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const nextName =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : existing.name;

    let nextEmail = existing.email;
    if (body.email !== undefined) {
      const candidate =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!candidate || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
        return jsonNoStore({ error: 'Valid manager email is required.' }, 400);
      }
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, candidate), ne(users.id, id)))
        .limit(1);
      if (conflict) {
        return jsonNoStore(
          { error: 'Another account already uses this email.' },
          409
        );
      }
      nextEmail = candidate;
    }

    let nextPasswordHash = existing.passwordHash;
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6) {
        return jsonNoStore(
          { error: 'Password must be at least 6 characters.' },
          400
        );
      }
      nextPasswordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    }

    const nextIsActive =
      typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;

    const [updated] = await db
      .update(users)
      .set({
        name: nextName,
        email: nextEmail,
        passwordHash: nextPasswordHash,
        isActive: nextIsActive,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), eq(users.role, 'manager')))
      .returning();

    return jsonNoStore({
      manager: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/admin/managers/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update manager account: ${err.message}`
            : 'Failed to update manager account.',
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
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid manager identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.role, 'manager')))
      .returning({ id: users.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Manager account not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/admin/managers/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete manager account: ${err.message}`
            : 'Failed to delete manager account.',
      },
      500
    );
  }
}
