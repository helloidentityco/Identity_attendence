import bcrypt from 'bcryptjs';
import { desc, eq } from 'drizzle-orm';
import { db, users } from '@/db';
import { getKarachiTodayIso } from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

const BCRYPT_ROUNDS = 12;

function serializeManager(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.role, 'manager'))
      .orderBy(desc(users.createdAt));

    return jsonNoStore({
      managers: rows.map(serializeManager),
    });
  } catch (err) {
    console.error('[GET /api/admin/managers] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load managers: ${err.message}`
            : 'Failed to load managers.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const email = rawEmail.toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name) {
      return jsonNoStore({ error: 'Manager name is required.' }, 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonNoStore({ error: 'Valid manager email is required.' }, 400);
    }
    if (password.length < 6) {
      return jsonNoStore(
        { error: 'Manager password must be at least 6 characters.' },
        400
      );
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      return jsonNoStore(
        { error: 'An account with this email already exists.' },
        409
      );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const codeSuffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

    const [created] = await db
      .insert(users)
      .values({
        employeeCode: `MGR-${codeSuffix}`,
        name,
        email,
        passwordHash,
        role: 'manager',
        department: '',
        designation: 'Office Manager',
        monthlyBaseSalary: '0.00',
        shiftStart: '09:00',
        shiftEnd: '17:00',
        joinDate: getKarachiTodayIso(),
        isActive: true,
      })
      .returning();

    return jsonNoStore({ manager: serializeManager(created) }, 201);
  } catch (err) {
    console.error('[POST /api/admin/managers] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to create manager account: ${err.message}`
            : 'Failed to create manager account.',
      },
      500
    );
  }
}
