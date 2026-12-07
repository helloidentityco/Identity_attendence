import { and, eq } from 'drizzle-orm';
import {
  attendanceLogs,
  db,
  users,
  type AttendanceLogRecord,
  type QrAttendanceAction,
} from '@/db';
import {
  getKarachiTime24,
  getKarachiTodayIso,
  isValidHHMM,
  isValidIsoDate,
  isValidUuid,
  mapDbAttendanceToUi,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { timeToMinutes } from '@/lib/timeUtils';
import { AttendanceRecord } from '@/types';

export type TodayAttendanceActionState =
  | QrAttendanceAction
  | 'already_completed'
  | 'on_leave';

export type AttendanceMutationResult =
  | {
      ok: true;
      record: AttendanceRecord;
      statusCode: 200 | 201;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    };

/**
 * Inspects today's Asia/Karachi attendance row for an employee and returns
 * the next eligible self-service attendance action.
 */
export async function getEmployeeTodayAttendanceAction(
  employeeId: string
): Promise<TodayAttendanceActionState> {
  const today = getKarachiTodayIso();

  const [existing] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, employeeId),
        eq(attendanceLogs.attendanceDate, today)
      )
    )
    .limit(1);

  if (!existing) {
    return 'check_in';
  }

  if (existing.status === 'paid_leave' || existing.status === 'unpaid_leave') {
    return 'on_leave';
  }

  if (existing.checkInAt && !existing.checkOutAt) {
    return 'check_out';
  }

  return 'already_completed';
}

export async function performCheckIn(params: {
  employeeId: string;
  actorId: string;
  actorRole: 'admin' | 'employee';
  attendanceDate?: string;
  customTime24?: string;
  graceMinutes?: number;
  notes?: string | null;
}): Promise<AttendanceMutationResult> {
  if (!isValidUuid(params.employeeId)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMPLOYEE_ID',
      error: 'Valid employeeId is required.',
    };
  }

  const [employee] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, params.employeeId), eq(users.role, 'employee')))
    .limit(1);

  if (!employee) {
    return {
      ok: false,
      status: 404,
      code: 'EMPLOYEE_NOT_FOUND',
      error: 'Employee not found.',
    };
  }

  if (!employee.isActive) {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_INACTIVE',
      error: 'This account is inactive. Please contact HR Administration.',
    };
  }

  const attendanceDate =
    params.actorRole === 'admin' &&
    typeof params.attendanceDate === 'string' &&
    isValidIsoDate(params.attendanceDate.trim())
      ? params.attendanceDate.trim()
      : getKarachiTodayIso();

  const checkInHHMM =
    params.actorRole === 'admin' &&
    typeof params.customTime24 === 'string' &&
    isValidHHMM(params.customTime24.trim())
      ? params.customTime24.trim()
      : getKarachiTime24();

  const graceMinutes =
    typeof params.graceMinutes === 'number' &&
    Number.isFinite(params.graceMinutes) &&
    params.graceMinutes >= 0
      ? Math.floor(params.graceMinutes)
      : 0;

  const [existing] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, employee.id),
        eq(attendanceLogs.attendanceDate, attendanceDate)
      )
    )
    .limit(1);

  if (existing) {
    if (existing.checkInAt) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CHECKED_IN',
        error:
          'You have already checked in for this working day. Duplicate check-ins are not permitted.',
      };
    }
    if (
      existing.status === 'paid_leave' ||
      existing.status === 'unpaid_leave'
    ) {
      return {
        ok: false,
        status: 409,
        code: 'ON_APPROVED_LEAVE',
        error:
          'Cannot check in on an approved leave day. Contact HR Administration if this needs adjustment.',
      };
    }
    if (params.actorRole === 'employee') {
      return {
        ok: false,
        status: 409,
        code: 'RECORD_ALREADY_EXISTS',
        error:
          'An attendance record already exists for today. Only HR Administration can edit attendance records.',
      };
    }
  }

  const diffMins =
    timeToMinutes(checkInHHMM) - timeToMinutes(employee.shiftStart);
  const isLate = diffMins > graceMinutes;
  const lateMinutes = isLate ? Math.max(0, diffMins) : 0;
  const dbStatus = isLate ? 'late' : 'on_time';
  const checkInAt = toKarachiTimestamp(attendanceDate, checkInHHMM);
  const now = new Date();

  if (existing) {
    const [updated] = await db
      .update(attendanceLogs)
      .set({
        scheduledStart: employee.shiftStart,
        scheduledEnd: employee.shiftEnd,
        checkInAt,
        checkOutAt: null,
        status: dbStatus,
        lateMinutes,
        markedBy: 'admin',
        markedByUserId: params.actorId,
        leaveRequestId: null,
        updatedAt: now,
      })
      .where(eq(attendanceLogs.id, existing.id))
      .returning();

    return {
      ok: true,
      record: mapDbAttendanceToUi(updated),
      statusCode: 201,
    };
  }

  try {
    const [inserted] = await db
      .insert(attendanceLogs)
      .values({
        employeeId: employee.id,
        attendanceDate,
        scheduledStart: employee.shiftStart,
        scheduledEnd: employee.shiftEnd,
        checkInAt,
        checkOutAt: null,
        status: dbStatus,
        lateMinutes,
        markedBy: params.actorRole === 'admin' ? 'admin' : 'self',
        markedByUserId: params.actorId,
        leaveRequestId: null,
        notes: params.notes ?? null,
        updatedAt: now,
      })
      .returning();

    return {
      ok: true,
      record: mapDbAttendanceToUi(inserted),
      statusCode: 201,
    };
  } catch (insertErr: unknown) {
    const pgCode =
      (insertErr as { code?: string; cause?: { code?: string } })?.code ??
      (insertErr as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CHECKED_IN',
        error: 'Already checked in for this working day.',
      };
    }
    throw insertErr;
  }
}

export async function performCheckOut(params: {
  employeeId: string;
  actorRole: 'admin' | 'employee';
  attendanceDate?: string;
  customTime24?: string;
  notes?: string | null;
}): Promise<AttendanceMutationResult> {
  if (!isValidUuid(params.employeeId)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMPLOYEE_ID',
      error: 'Valid employeeId is required.',
    };
  }

  const attendanceDate =
    params.actorRole === 'admin' &&
    typeof params.attendanceDate === 'string' &&
    isValidIsoDate(params.attendanceDate.trim())
      ? params.attendanceDate.trim()
      : getKarachiTodayIso();

  const checkOutHHMM =
    params.actorRole === 'admin' &&
    typeof params.customTime24 === 'string' &&
    isValidHHMM(params.customTime24.trim())
      ? params.customTime24.trim()
      : getKarachiTime24();

  const [existing]: AttendanceLogRecord[] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, params.employeeId),
        eq(attendanceLogs.attendanceDate, attendanceDate)
      )
    )
    .limit(1);

  if (!existing || !existing.checkInAt) {
    return {
      ok: false,
      status: 400,
      code: 'NOT_CHECKED_IN',
      error: 'Cannot check out before checking in for today.',
    };
  }

  if (existing.checkOutAt) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CHECKED_OUT',
      error:
        'You have already checked out for this working day. Duplicate check-outs are not permitted.',
    };
  }

  let checkOutAt = toKarachiTimestamp(attendanceDate, checkOutHHMM);
  if (checkOutAt < existing.checkInAt) {
    if (params.actorRole === 'employee') {
      checkOutAt = existing.checkInAt;
    } else {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_CHECKOUT_TIME',
        error: 'Check-out time must be later than or equal to check-in time.',
      };
    }
  }

  const nextNotes =
    params.notes !== undefined
      ? existing.notes
        ? `${existing.notes}; ${params.notes}`
        : params.notes
      : existing.notes;

  const [updated] = await db
    .update(attendanceLogs)
    .set({
      checkOutAt,
      notes: nextNotes,
      updatedAt: new Date(),
    })
    .where(eq(attendanceLogs.id, existing.id))
    .returning();

  return {
    ok: true,
    record: mapDbAttendanceToUi(updated),
    statusCode: 200,
  };
}
