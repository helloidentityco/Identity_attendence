import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, users } from '@/db';
import { ensureInitialSeed } from '@/lib/ensureSeeded';
import {
  mapDbUserToCurrentUser,
  timestampToKarachiIsoDate,
} from '@/lib/dbMappers';
import {
  buildSessionCookieHeader,
  createSessionToken,
  jsonNoStore,
  verifyMutationOrigin,
} from '@/lib/serverSession';

export type PortalLoginRole = 'admin' | 'employee' | 'manager';

/**
 * Shared server-side login handler for:
 * - POST /api/auth/admin/login    (enforcedRole = 'admin')
 * - POST /api/auth/employee/login (enforcedRole = 'employee')
 * - POST /api/auth/login          (role provided in request body)
 */
export async function handleRoleLogin(
  request: Request,
  enforcedRole?: PortalLoginRole
) {
  try {
    if (!verifyMutationOrigin(request)) {
      return jsonNoStore(
        { error: 'Forbidden: cross-origin login request rejected.' },
        403
      );
    }

    await ensureInitialSeed();

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      password?: unknown;
      role?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request body.' }, 400);
    }

    const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const requestedRole: PortalLoginRole | null =
      enforcedRole ??
      (body.role === 'admin' ||
      body.role === 'employee' ||
      body.role === 'manager'
        ? body.role
        : null);

    if (!requestedRole) {
      return jsonNoStore(
        { error: 'Portal role must be "admin", "employee", or "manager".' },
        400
      );
    }

    if (!rawEmail || !password) {
      return jsonNoStore(
        {
          error:
            requestedRole === 'admin'
              ? 'Please enter both administrator email/username and password.'
              : requestedRole === 'manager'
                ? 'Please enter both manager email and password.'
                : 'Please enter both your employee email and password.',
        },
        400
      );
    }

    const normalizedEmail = rawEmail.toLowerCase();

    let user;
    if (requestedRole === 'admin' && normalizedEmail === 'admin') {
      const [adminRow] = await db
        .select()
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(1);
      user = adminRow;
    } else {
      const [matchedRow] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      user = matchedRow;
    }

    if (!user || user.role !== requestedRole) {
      return jsonNoStore(
        {
          error:
            requestedRole === 'admin'
              ? 'Invalid administrator email/username or password.'
              : requestedRole === 'manager'
                ? 'Invalid manager email or password.'
                : 'Invalid employee email or password.',
        },
        401
      );
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return jsonNoStore(
        {
          error:
            requestedRole === 'admin'
              ? 'Invalid administrator email/username or password.'
              : 'Invalid employee email or password.',
        },
        401
      );
    }

    if (!user.isActive) {
      return jsonNoStore(
        {
          error:
            'This account is inactive. Please contact HR Administration.',
        },
        403
      );
    }

    const token = createSessionToken({
      userId: user.id,
      role: user.role,
    });

    const currentUser = mapDbUserToCurrentUser(user);
    const adminUpdatedAt =
      user.role === 'admin'
        ? timestampToKarachiIsoDate(user.updatedAt)
        : undefined;

    return jsonNoStore(
      {
        ok: true,
        currentUser,
        adminUpdatedAt,
      },
      200,
      {
        'Set-Cookie': buildSessionCookieHeader(request, token),
      }
    );
  } catch (err) {
    console.error('[handleRoleLogin] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Authentication service error: ${err.message}`
            : 'Authentication failed unexpectedly.',
      },
      500
    );
  }
}
