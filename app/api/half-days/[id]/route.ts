import { and, eq, inArray } from 'drizzle-orm';
import { attendanceLogs, db, halfDayRequests, users } from '@/db';
import {
  isValidUuid,
  mapDbHalfDayToUi,
  mapUiLeaveDecisionToDb,
  resolveCheckoutTimestamp,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin, requireHrAccess } from '@/lib/serverSession';
import { LeaveStatus } from '@/types';

export const dynamic = 'force-dynamic';

function parseHalfDayDecision(body: {
  decision?: unknown;
  status?: unknown;
  payType?: unknown;
}): {
  status: 'approved' | 'rejected';
  payType: 'paid' | 'unpaid' | null;
} | null {
  if (body.decision === 'approve') {
    if (
      body.payType !== undefined &&
      body.payType !== 'paid' &&
      body.payType !== 'unpaid'
    ) {
      return null;
    }
    return {
      status: 'approved',
      payType: body.payType === 'unpaid' ? 'unpaid' : 'paid',
    };
  }

  if (body.decision === 'reject') {
    return { status: 'rejected', payType: null };
  }

  const rawUi = body.decision ?? body.status;
  if (typeof rawUi === 'string') {
    return mapUiLeaveDecisionToDb(
      rawUi as Exclude<LeaveStatus, 'Pending'>
    );
  }

  return null;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore(
        { error: 'Invalid half-day request identifier.' },
        400
      );
    }

    const body = (await request.json().catch(() => null)) as {
      decision?: unknown;
      status?: unknown;
      payType?: unknown;
      adminNote?: unknown;
      reviewerNote?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const parsedDecision = parseHalfDayDecision(body);
    if (!parsedDecision) {
      return jsonNoStore(
        {
          error:
            'Provide decision "approve" (with payType "paid" or "unpaid"), "reject", or status "Approved - Paid" | "Approved - Unpaid" | "Rejected".',
        },
        400
      );
    }

    const [existing] = await db
      .select()
      .from(halfDayRequests)
      .where(eq(halfDayRequests.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Half-day request not found.' }, 404);
    }

    const rawNote =
      body.adminNote !== undefined ? body.adminNote : body.reviewerNote;
    const cleanNote =
      rawNote !== undefined
        ? typeof rawNote === 'string' && rawNote.trim()
          ? rawNote.trim()
          : null
        : existing.adminNote ?? null;

    const now = new Date();

    const [updated] = await db
      .update(halfDayRequests)
      .set({
        status: parsedDecision.status,
        payType: parsedDecision.payType,
        adminNote: cleanNote,
        reviewedBy: adminUser.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(halfDayRequests.id, id))
      .returning();

    if (updated.status === 'rejected') {
      if (existing.status === 'approved') {
        await db
          .delete(attendanceLogs)
          .where(
            and(
              eq(attendanceLogs.employeeId, updated.employeeId),
              eq(attendanceLogs.attendanceDate, updated.requestDate),
              eq(attendanceLogs.markedBy, 'leave_sync'),
              inArray(attendanceLogs.status, ['paid_half_day', 'unpaid_half_day'])
            )
          );
      }

      return jsonNoStore({
        halfDayRequest: mapDbHalfDayToUi(updated),
      });
    }

    // Approved: sync to attendance_logs with exact time range and 0 late / 0 OT
    const [employee] = await db
      .select({ shiftStart: users.shiftStart, shiftEnd: users.shiftEnd })
      .from(users)
      .where(eq(users.id, updated.employeeId))
      .limit(1);

    const scheduledStart = employee?.shiftStart ?? '09:00';
    const scheduledEnd = employee?.shiftEnd ?? '17:00';
    const checkInAt = toKarachiTimestamp(updated.requestDate, updated.startTime);
    const checkOutAt = resolveCheckoutTimestamp(
      updated.requestDate,
      checkInAt,
      updated.endTime
    );
    const dbAttendanceStatus =
      updated.payType === 'unpaid' ? 'unpaid_half_day' : 'paid_half_day';
    const noteText =
      cleanNote ||
      `Approved Half Day (${updated.payType === 'unpaid' ? 'unpaid' : 'paid'})`;

    await db
      .insert(attendanceLogs)
      .values({
        employeeId: updated.employeeId,
        attendanceDate: updated.requestDate,
        scheduledStart,
        scheduledEnd,
        checkInAt,
        checkOutAt,
        status: dbAttendanceStatus,
        lateMinutes: 0,
        lateOffsetMinutes: 0,
        overtimeMinutes: 0,
        markedBy: 'leave_sync',
        markedByUserId: adminUser.id,
        leaveRequestId: null,
        leaveType: null,
        isUnapprovedHalfDay: false,
        notes: noteText,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [attendanceLogs.employeeId, attendanceLogs.attendanceDate],
        set: {
          scheduledStart,
          scheduledEnd,
          checkInAt,
          checkOutAt,
          status: dbAttendanceStatus,
          lateMinutes: 0,
          lateOffsetMinutes: 0,
          overtimeMinutes: 0,
          markedBy: 'leave_sync',
          markedByUserId: adminUser.id,
          leaveRequestId: null,
          leaveType: null,
          isUnapprovedHalfDay: false,
          notes: noteText,
          updatedAt: now,
        },
      });

    return jsonNoStore({
      halfDayRequest: mapDbHalfDayToUi(updated),
    });
  } catch (err) {
    console.error('[PATCH /api/half-days/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update half-day request: ${err.message}`
            : 'Failed to update half-day request.',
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
    const auth = await requireHrAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore(
        { error: 'Invalid half-day request identifier.' },
        400
      );
    }

    const [existing] = await db
      .select()
      .from(halfDayRequests)
      .where(eq(halfDayRequests.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Half-day request not found.' }, 404);
    }

    if (actor.role === 'employee' && existing.employeeId !== actor.id) {
      return jsonNoStore(
        {
          error:
            'Forbidden: you can only withdraw your own half-day requests.',
        },
        403
      );
    }

    if (existing.status !== 'pending') {
      return jsonNoStore(
        { error: 'Only pending half-day requests can be withdrawn.' },
        409
      );
    }

    const [deleted] = await db
      .delete(halfDayRequests)
      .where(eq(halfDayRequests.id, id))
      .returning({ id: halfDayRequests.id });

    return jsonNoStore({ ok: true, deletedId: deleted?.id ?? id });
  } catch (err) {
    console.error('[DELETE /api/half-days/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to withdraw half-day request: ${err.message}`
            : 'Failed to withdraw half-day request.',
      },
      500
    );
  }
}
