import { asc, sql } from 'drizzle-orm';
import { db, designations } from '@/db';
import { jsonNoStore, requireAdmin, requireHrAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireHrAccess(request);
    if (auth.response) return auth.response;

    const rows = await db
      .select()
      .from(designations)
      .orderBy(asc(designations.name));

    return jsonNoStore({
      designations: rows.map((row) => ({
        id: row.id,
        name: row.name,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[GET /api/designations] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load designations: ${err.message}`
            : 'Failed to load designations.',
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
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return jsonNoStore({ error: 'Designation name is required.' }, 400);
    }
    if (name.length > 120) {
      return jsonNoStore(
        { error: 'Designation name must be 120 characters or fewer.' },
        400
      );
    }

    const [duplicate] = await db
      .select({ id: designations.id })
      .from(designations)
      .where(sql`lower(trim(${designations.name})) = ${name.toLowerCase()}`)
      .limit(1);

    if (duplicate) {
      return jsonNoStore(
        { error: 'A designation with this name already exists.' },
        409
      );
    }

    const [inserted] = await db
      .insert(designations)
      .values({ name })
      .returning();

    return jsonNoStore(
      {
        designation: {
          id: inserted.id,
          name: inserted.name,
          createdAt: inserted.createdAt.toISOString(),
        },
      },
      201
    );
  } catch (err: unknown) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      return jsonNoStore(
        { error: 'A designation with this name already exists.' },
        409
      );
    }

    console.error('[POST /api/designations] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to create designation: ${err.message}`
            : 'Failed to create designation.',
      },
      500
    );
  }
}
