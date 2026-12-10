import { desc, eq } from 'drizzle-orm';
import { db, leaveRequests } from '@/db';
import {
  expandLeaveDates,
  isValidIsoDate,
  isValidUuid,
  mapDbLeaveToUi,
  mapUiLeaveTypeToDb,
} from '@/lib/dbMappers';
import { jsonNoStore, requireHrAccess } from '@/lib/serverSession';
import { LeaveType } from '@/types';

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
            .from(leaveRequests)
            .orderBy(desc(leaveRequests.createdAt))
        : await db
            .select()
            .from(leaveRequests)
            .where(eq(leaveRequests.employeeId, sessionUser.id))
            .orderBy(desc(leaveRequests.createdAt));

    return jsonNoStore({
      leaveRequests: rows.map(mapDbLeaveToUi),
    });
  } catch (err) {
    console.error('[GET /api/leaves] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load leave requests: ${err.message}`
            : 'Failed to load leave requests.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireHrAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const body = (await request.json().catch(() => null)) as {
      employeeId?: unknown;
      leaveType?: unknown;
      startDate?: unknown;
      endDate?: unknown;
      days?: unknown;
      reason?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const targetEmployeeId =
      actor.role === 'employee'
        ? actor.id
        : typeof body.employeeId === 'string'
          ? body.employeeId.trim()
          : '';

    if (!isValidUuid(targetEmployeeId)) {
      return jsonNoStore({ error: 'Valid employeeId is required.' }, 400);
    }

    if (
      actor.role === 'employee' &&
      body.employeeId &&
      body.employeeId !== actor.id
    ) {
      return jsonNoStore(
        { error: 'Forbidden: employees can only submit leave requests for themselves.' },
        403
      );
    }

    const dbLeaveType = mapUiLeaveTypeToDb(body.leaveType as LeaveType);
    if (!dbLeaveType) {
      return jsonNoStore({ error: 'Invalid leave type selected.' }, 400);
    }

    const startDate =
      typeof body.startDate === 'string' ? body.startDate.trim() : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      return jsonNoStore(
        { error: 'Start and end dates must use YYYY-MM-DD format.' },
        400
      );
    }

    if (endDate < startDate) {
      return jsonNoStore(
        { error: 'End date cannot be earlier than start date.' },
        400
      );
    }

    if (!reason) {
      return jsonNoStore(
        { error: 'Please provide a brief reason for your leave request.' },
        400
      );
    }

    const computedDays = expandLeaveDates(startDate, endDate).length;
    const requestedDays =
      typeof body.days === 'number' && Number.isInteger(body.days) && body.days > 0
        ? body.days
        : computedDays;
    const totalDays = Math.max(1, requestedDays);

    try {
      const [inserted] = await db
        .insert(leaveRequests)
        .values({
          employeeId: targetEmployeeId,
          leaveType: dbLeaveType,
          startDate,
          endDate,
          totalDays,
          reason,
          status: 'pending',
          payType: null,
        })
        .returning();

      return jsonNoStore({ leaveRequest: mapDbLeaveToUi(inserted) }, 201);
    } catch (insertErr: unknown) {
      const pgCode =
        (insertErr as { code?: string; cause?: { code?: string } })?.code ??
        (insertErr as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        return jsonNoStore(
          {
            error:
              'A leave request with the same type and date range already exists.',
          },
          409
        );
      }
      throw insertErr;
    }
  } catch (err) {
    console.error('[POST /api/leaves] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to submit leave request: ${err.message}`
            : 'Failed to submit leave request.',
      },
      500
    );
  }
}
