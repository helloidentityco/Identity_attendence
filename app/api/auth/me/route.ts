import { and, eq, sql } from 'drizzle-orm';
import { db, users } from '@/db';
import { ensureInitialSeed } from '@/lib/ensureSeeded';
import {
  mapDbUserToCurrentUser,
  timestampToKarachiIsoDate,
} from '@/lib/dbMappers';
import { getSessionUser, jsonNoStore } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await ensureInitialSeed();

    const [sessionUser, countResult] = await Promise.all([
      getSessionUser(request),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.role, 'employee'), eq(users.isActive, true))),
    ]);

    const activeStaffCount = countResult[0]?.count ?? 0;

    if (!sessionUser) {
      return jsonNoStore({
        authenticated: false,
        currentUser: null,
        adminUpdatedAt: undefined,
        activeStaffCount,
      });
    }

    return jsonNoStore({
      authenticated: true,
      currentUser: mapDbUserToCurrentUser(sessionUser),
      adminUpdatedAt:
        sessionUser.role === 'admin'
          ? timestampToKarachiIsoDate(sessionUser.updatedAt)
          : undefined,
      activeStaffCount,
    });
  } catch (err) {
    console.error('[GET /api/auth/me] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to verify session: ${err.message}`
            : 'Failed to verify session.',
      },
      500
    );
  }
}
