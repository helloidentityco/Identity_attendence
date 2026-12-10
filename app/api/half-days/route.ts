import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, halfDayRequests } from '@/db';
import {
  isValidHHMM,
  isValidIsoDate,
  mapDbHalfDayToUi,
} from '@/lib/dbMappers';
import { jsonNoStore, requireHrAccess, requireSession } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireHrAccess(request);
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

    const rows =
      sessionUser.role === 'admin'
        ? await db
            .select()
            .from(halfDayRequests)
            .orderBy(desc(halfDayRequests.createdAt))
        : await db
            .select()
            .from(halfDayRequests)
            .where(eq(halfDayRequests.employeeId, sessionUser.id))
            .orderBy(desc(halfDayRequests.createdAt));

    return jsonNoStore({
      halfDayRequests: rows.map(mapDbHalfDayToUi),
    });
  } catch (err) {
    console.error('[GET /api/half-days] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load half-day requests: ${err.message}`
            : 'Failed to load half-day requests.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireSession(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    if (actor.role !== 'employee') {
      return jsonNoStore(
        { error: 'Only active employees can submit half-day requests.' },
        403
      );
    }

    const body = (await request.json().catch(() => null)) as {
      requestDate?: unknown;
      startTime?: unknown;
      endTime?: unknown;
      reason?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const requestDate =
      typeof body.requestDate === 'string' ? body.requestDate.trim() : '';
    const startTime =
      typeof body.startTime === 'string' ? body.startTime.trim() : '';
    const endTime =
      typeof body.endTime === 'string' ? body.endTime.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!isValidIsoDate(requestDate)) {
      return jsonNoStore(
        { error: 'requestDate must use YYYY-MM-DD format.' },
        400
      );
    }

    if (!isValidHHMM(startTime) || !isValidHHMM(endTime)) {
      return jsonNoStore(
        { error: 'startTime and endTime must use HH:mm (24h) format.' },
        400
      );
    }

    if (startTime === endTime) {
      return jsonNoStore(
        { error: 'Start time and end time cannot be the same.' },
        400
      );
    }

    if (!reason) {
      return jsonNoStore(
        { error: 'Please provide a brief reason for your half-day request.' },
        400
      );
    }

    const [duplicate] = await db
      .select({ id: halfDayRequests.id })
      .from(halfDayRequests)
      .where(
        and(
          eq(halfDayRequests.employeeId, actor.id),
          eq(halfDayRequests.requestDate, requestDate),
          inArray(halfDayRequests.status, ['pending', 'approved'])
        )
      )
      .limit(1);

    if (duplicate) {
      return jsonNoStore(
        {
          error:
            'A pending or approved half-day request already exists for this date.',
        },
        409
      );
    }

    const [inserted] = await db
      .insert(halfDayRequests)
      .values({
        employeeId: actor.id,
        requestDate,
        startTime,
        endTime,
        reason,
        status: 'pending',
        payType: null,
      })
      .returning();

    return jsonNoStore({ halfDayRequest: mapDbHalfDayToUi(inserted) }, 201);
  } catch (err) {
    console.error('[POST /api/half-days] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to submit half-day request: ${err.message}`
            : 'Failed to submit half-day request.',
      },
      500
    );
  }
}
