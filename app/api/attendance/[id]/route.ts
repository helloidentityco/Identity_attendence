import { eq } from 'drizzle-orm';
import { attendanceLogs, db, users } from '@/db';
import {
  computeArrivalLateMinutes,
  computeLateOffsetAndOvertime,
  isValidHHMM,
  isValidUuid,
  mapDbAttendanceToUi,
  mapUiAttendanceStatusToDb,
  parseLeaveTypeInput,
  resolveCheckoutTimestamp,
  resolveShiftWindow,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';
import { AttendanceStatus } from '@/types';

export const dynamic = 'force-dynamic';

const ALLOWED_STATUSES: AttendanceStatus[] = [
  'On Time',
  'Late',
  'Late Covered',
  'Absent',
  'Paid Leave',
  'Unpaid Leave',
  'Paid Half Day',
  'Unpaid Half Day',
];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // Strictly Admin-only: employees can never edit attendance records
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid attendance record identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(attendanceLogs)
      .where(eq(attendanceLogs.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Attendance record not found.' }, 404);
    }

    const [employeeRow] = await db
      .select({ graceMinutes: users.graceMinutes })
      .from(users)
      .where(eq(users.id, existing.employeeId))
      .limit(1);
    const employeeGraceMinutes = Math.max(0, employeeRow?.graceMinutes ?? 0);

    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      payType?: unknown;
      leaveType?: unknown;
      checkInTime?: unknown;
      checkOutTime?: unknown;
      notes?: unknown;
      note?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    let nextDbStatus = existing.status;
    if (body.status !== undefined) {
      const rawStatus =
        typeof body.status === 'string' ? body.status.trim() : '';
      let resolvedUiStatus: AttendanceStatus | null = null;
      if (rawStatus === 'Present' || rawStatus === 'On Time') {
        resolvedUiStatus = 'On Time';
      } else if (rawStatus === 'Covered' || rawStatus === 'Late Covered') {
        resolvedUiStatus = 'Late Covered';
      } else if (rawStatus === 'Leave') {
        resolvedUiStatus =
          body.payType === 'unpaid' ? 'Unpaid Leave' : 'Paid Leave';
      } else if (rawStatus === 'Half Day' || rawStatus === 'Half-Day') {
        resolvedUiStatus =
          body.payType === 'unpaid' ? 'Unpaid Half Day' : 'Paid Half Day';
      } else if (ALLOWED_STATUSES.includes(rawStatus as AttendanceStatus)) {
        resolvedUiStatus = rawStatus as AttendanceStatus;
      }

      if (!resolvedUiStatus) {
        return jsonNoStore({ error: 'Invalid attendance status.' }, 400);
      }
      nextDbStatus = mapUiAttendanceStatusToDb(resolvedUiStatus);
    }

    let nextCheckInAt = existing.checkInAt;
    let nextCheckOutAt = existing.checkOutAt;
    let nextLateMinutes = existing.lateMinutes;
    let nextLateOffsetMinutes = existing.lateOffsetMinutes ?? 0;
    let nextOvertimeMinutes = existing.overtimeMinutes ?? 0;
    let nextLeaveType = existing.leaveType ?? null;

    if (
      nextDbStatus === 'absent' ||
      nextDbStatus === 'paid_leave' ||
      nextDbStatus === 'unpaid_leave'
    ) {
      nextCheckInAt = null;
      nextCheckOutAt = null;
      nextLateMinutes = 0;
      nextLateOffsetMinutes = 0;
      nextOvertimeMinutes = 0;

      if (nextDbStatus === 'absent') {
        nextLeaveType = null;
      } else if (body.leaveType !== undefined) {
        const parsed = parseLeaveTypeInput(body.leaveType);
        if (!parsed) {
          return jsonNoStore(
            {
              error:
                'Please select a valid Leave Type (Annual Leave, Sick Leave, Personal Leave, or Emergency Leave).',
            },
            400
          );
        }
        nextLeaveType = parsed;
      } else if (!nextLeaveType) {
        return jsonNoStore(
          {
            error:
              'Please select a valid Leave Type (Annual Leave, Sick Leave, Personal Leave, or Emergency Leave).',
          },
          400
        );
      }
    } else {
      nextLeaveType = null;
      if (body.checkInTime === null || body.checkInTime === '') {
        nextCheckInAt = null;
      } else if (typeof body.checkInTime === 'string') {
        const trimmed = body.checkInTime.trim();
        if (!isValidHHMM(trimmed)) {
          return jsonNoStore(
            { error: 'checkInTime must use 24-hour HH:mm format.' },
            400
          );
        }
        nextCheckInAt = toKarachiTimestamp(existing.attendanceDate, trimmed);
      }

      if (body.checkOutTime === null || body.checkOutTime === '') {
        nextCheckOutAt = null;
      } else if (typeof body.checkOutTime === 'string') {
        const trimmed = body.checkOutTime.trim();
        if (!isValidHHMM(trimmed)) {
          return jsonNoStore(
            { error: 'checkOutTime must use 24-hour HH:mm format.' },
            400
          );
        }
        nextCheckOutAt = resolveCheckoutTimestamp(
          existing.attendanceDate,
          nextCheckInAt,
          trimmed
        );
      }

      if (nextCheckInAt && nextCheckOutAt && nextCheckOutAt < nextCheckInAt) {
        return jsonNoStore(
          { error: 'Check-out time must be later than or equal to check-in time.' },
          400
        );
      }

      const isHalfDayDb =
        nextDbStatus === 'paid_half_day' || nextDbStatus === 'unpaid_half_day';

      if (isHalfDayDb) {
        if (!nextCheckInAt || !nextCheckOutAt) {
          return jsonNoStore(
            { error: 'Half Day requires both From and To times.' },
            400
          );
        }
        if (nextCheckOutAt.getTime() === nextCheckInAt.getTime()) {
          return jsonNoStore(
            { error: 'Half Day To time must differ from From time.' },
            400
          );
        }
        nextLateMinutes = 0;
        nextLateOffsetMinutes = 0;
        nextOvertimeMinutes = 0;
      } else {
        const { shiftStartAt, shiftEndAt } = resolveShiftWindow(
          existing.attendanceDate,
          existing.scheduledStart,
          existing.scheduledEnd
        );

        if (nextCheckInAt) {
          nextLateMinutes = computeArrivalLateMinutes(
            nextCheckInAt,
            shiftStartAt,
            employeeGraceMinutes
          );
          nextDbStatus = nextLateMinutes > 0 ? 'late' : 'on_time';
        } else {
          nextLateMinutes = 0;
        }

        if (nextCheckOutAt) {
          const calc = computeLateOffsetAndOvertime({
            attendanceDate: existing.attendanceDate,
            lateMinutes: nextLateMinutes,
            checkOutAt: nextCheckOutAt,
            shiftEndAt,
          });
          nextLateOffsetMinutes = calc.lateOffsetMinutes;
          nextOvertimeMinutes = calc.overtimeMinutes;
          if (
            nextDbStatus === 'late' &&
            nextLateMinutes > 0 &&
            calc.effectiveLateMinutes === 0
          ) {
            nextDbStatus = 'covered';
          }
        } else {
          nextLateOffsetMinutes = 0;
          nextOvertimeMinutes = 0;
        }
      }
    }

    const rawNote =
      body.notes !== undefined
        ? body.notes
        : body.note !== undefined
          ? body.note
          : undefined;
    const nextNotes =
      rawNote === undefined
        ? existing.notes
        : typeof rawNote === 'string' && rawNote.trim()
          ? rawNote.trim()
          : null;

    const [updated] = await db
      .update(attendanceLogs)
      .set({
        status: nextDbStatus,
        leaveType: nextLeaveType,
        isUnapprovedHalfDay: false,
        checkInAt: nextCheckInAt,
        checkOutAt: nextCheckOutAt,
        lateMinutes: nextLateMinutes,
        lateOffsetMinutes: nextLateOffsetMinutes,
        overtimeMinutes: nextOvertimeMinutes,
        notes: nextNotes,
        markedBy: 'admin',
        markedByUserId: adminUser.id,
        updatedAt: new Date(),
      })
      .where(eq(attendanceLogs.id, id))
      .returning();

    return jsonNoStore({ record: mapDbAttendanceToUi(updated) }, 200);
  } catch (err) {
    console.error('[PATCH /api/attendance/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update attendance record: ${err.message}`
            : 'Failed to update attendance record.',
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
      return jsonNoStore({ error: 'Invalid attendance record identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(attendanceLogs)
      .where(eq(attendanceLogs.id, id))
      .returning({ id: attendanceLogs.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Attendance record not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id }, 200);
  } catch (err) {
    console.error('[DELETE /api/attendance/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete attendance record: ${err.message}`
            : 'Failed to delete attendance record.',
      },
      500
    );
  }
}
