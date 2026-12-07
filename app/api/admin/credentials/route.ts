import bcrypt from 'bcryptjs';
import { and, eq, ne } from 'drizzle-orm';
import { db, users } from '@/db';
import { timestampToKarachiIsoDate } from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

const BCRYPT_ROUNDS = 12;

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const body = (await request.json().catch(() => null)) as {
      currentPassword?: unknown;
      newPassword?: unknown;
      email?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request body.' }, 400);
    }

    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    const rawNextEmail =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!currentPassword) {
      return jsonNoStore(
        { error: 'Please enter your current password.' },
        400
      );
    }

    const matchesCurrent = await bcrypt.compare(
      currentPassword,
      adminUser.passwordHash
    );
    if (!matchesCurrent) {
      return jsonNoStore(
        { error: 'Current administrator password is incorrect.' },
        401
      );
    }

    if (newPassword.length < 8) {
      return jsonNoStore(
        { error: 'New password must be at least 8 characters long.' },
        400
      );
    }

    if (newPassword === currentPassword) {
      return jsonNoStore(
        { error: 'New password must differ from your current password.' },
        400
      );
    }

    const resolvedEmail = rawNextEmail || adminUser.email;
    if (!resolvedEmail.includes('@') || resolvedEmail.length > 255) {
      return jsonNoStore(
        { error: 'Please enter a valid administrator email address.' },
        400
      );
    }

    if (resolvedEmail !== adminUser.email) {
      const [conflict] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, resolvedEmail), ne(users.id, adminUser.id)))
        .limit(1);

      if (conflict) {
        return jsonNoStore(
          {
            error:
              'Administrator email must be separate from existing user email addresses.',
          },
          409
        );
      }
    }

    const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const now = new Date();

    const [updated] = await db
      .update(users)
      .set({
        email: resolvedEmail,
        passwordHash: newPasswordHash,
        updatedAt: now,
      })
      .where(eq(users.id, adminUser.id))
      .returning();

    return jsonNoStore({
      ok: true,
      email: updated.email,
      updatedAt: timestampToKarachiIsoDate(updated.updatedAt),
    });
  } catch (err) {
    console.error('[PATCH /api/admin/credentials] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update administrator credentials: ${err.message}`
            : 'Failed to update administrator credentials.',
      },
      500
    );
  }
}
