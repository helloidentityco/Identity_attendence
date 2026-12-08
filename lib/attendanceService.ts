import { and, eq } from 'drizzle-orm';
import {
  attendanceLogs,
  db,
  users,
  type AttendanceLogRecord,
  type QrAttendanceAction,
} from '@/db';
import {
  addDaysToIsoDate,
  computeLateOffsetAndOvertime,
  getKarachiTodayIso,
  isValidHHMM,
  isValidIsoDate,
  isValidUuid,
  mapDbAttendanceToUi,
  resolveCheckoutTimestamp,
  resolveShiftWindow,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { AttendanceRecord } from '@/types';

const CROSS_MIDNIGHT_OPEN_SHIFT_MAX_MS = 20 * 3_600_000;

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
 * Finds an active open shift (checked in, not yet checked out) for today
 * in Asia/Karachi, or from yesterday if checked in within the last 20 hours
 * (supports post-midnight checkouts after 12:00 AM PKT).
 */
export async function findOpenAttendanceLog(
  employeeId: string,
  now: Date = new Date()
): Promise<AttendanceLogRecord | null> {
  const today = getKarachiTodayIso(now);

  const [todayLog] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, employeeId),
        eq(attendanceLogs.attendanceDate, today)
      )
    )
    .limit(1);

  if (todayLog) {
    return todayLog.checkInAt && !todayLog.checkOutAt ? todayLog : null;
  }

  const yesterday = addDaysToIsoDate(today, -1);
  const [yesterdayLog] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, employeeId),
        eq(attendanceLogs.attendanceDate, yesterday)
      )
    )
    .limit(1);

  if (!yesterdayLog || !yesterdayLog.checkInAt || yesterdayLog.checkOutAt) {
    return null;
  }

  const elapsedMs = now.getTime() - yesterdayLog.checkInAt.getTime();
  if (elapsedMs >= 0 && elapsedMs <= CROSS_MIDNIGHT_OPEN_SHIFT_MAX_MS) {
    return yesterdayLog;
  }

  return null;
}

/**
 * Inspects today's Asia/Karachi attendance row (plus yesterday's open cross-midnight
 * shift if any) and returns the next eligible self-service attendance action.
 */
export async function getEmployeeTodayAttendanceAction(
  employeeId: string,
  now: Date = new Date()
): Promise<TodayAttendanceActionState> {
  const today = getKarachiTodayIso(now);

  const [existingToday] = await db
    .select()
    .from(attendanceLogs)
    .where(
      and(
        eq(attendanceLogs.employeeId, employeeId),
        eq(attendanceLogs.attendanceDate, today)
      )
    )
    .limit(1);

  if (existingToday) {
    if (
      existingToday.status === 'paid_leave' ||
      existingToday.status === 'unpaid_leave'
    ) {
      return 'on_leave';
    }

    if (existingToday.checkInAt && !existingToday.checkOutAt) {
      return 'check_out';
    }

    return 'already_completed';
  }

  const openYesterday = await findOpenAttendanceLog(employeeId, now);
  if (openYesterday) {
    return 'check_out';
  }

  return 'check_in';
}

export async function performCheckIn(params: {
  employeeId: string;
  actorId: string;
  actorRole: 'admin' | 'employee';
  attendanceDate?: string;
  customTime24?: string;
  graceMinutes?: number;
  notes?: string | null;
  now?: Date;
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

  const now = params.now ?? new Date();

  const attendanceDate =
    params.actorRole === 'admin' &&
    typeof params.attendanceDate === 'string' &&
    isValidIsoDate(params.attendanceDate.trim())
      ? params.attendanceDate.trim()
      : getKarachiTodayIso(now);

  const checkInAt =
    params.actorRole === 'admin' &&
    typeof params.customTime24 === 'string' &&
    isValidHHMM(params.customTime24.trim())
      ? toKarachiTimestamp(attendanceDate, params.customTime24.trim())
      : now;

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

  const { shiftStartAt } = resolveShiftWindow(
    attendanceDate,
    employee.shiftStart,
    employee.shiftEnd
  );

  const diffMins = Math.max(
    0,
    Math.floor((checkInAt.getTime() - shiftStartAt.getTime()) / 60000)
  );
  const isLate = diffMins > graceMinutes;
  const lateMinutes = isLate ? diffMins : 0;
  const dbStatus = isLate ? 'late' : 'on_time';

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
        lateOffsetMinutes: 0,
        overtimeMinutes: 0,
        markedBy: 'admin',
        markedByUserId: params.actorId,
        leaveRequestId: null,
        leaveType: null,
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
        lateOffsetMinutes: 0,
        overtimeMinutes: 0,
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
  now?: Date;
}): Promise<AttendanceMutationResult> {
  if (!isValidUuid(params.employeeId)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMPLOYEE_ID',
      error: 'Valid employeeId is required.',
    };
  }

  const now = params.now ?? new Date();
  let existing: AttendanceLogRecord | null = null;
  let checkOutAt: Date = now;

  if (
    params.actorRole === 'admin' &&
    (params.attendanceDate || params.customTime24)
  ) {
    const targetDate =
      typeof params.attendanceDate === 'string' &&
      isValidIsoDate(params.attendanceDate.trim())
        ? params.attendanceDate.trim()
        : getKarachiTodayIso(now);

    const [row] = await db
      .select()
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.employeeId, params.employeeId),
          eq(attendanceLogs.attendanceDate, targetDate)
        )
      )
      .limit(1);

    existing = row ?? null;
    if (!existing || !existing.checkInAt) {
      return {
        ok: false,
        status: 400,
        code: 'NOT_CHECKED_IN',
        error: 'Cannot check out before checking in for this date.',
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

    checkOutAt =
      typeof params.customTime24 === 'string' &&
      isValidHHMM(params.customTime24.trim())
        ? resolveCheckoutTimestamp(
            targetDate,
            existing.checkInAt,
            params.customTime24.trim()
          )
        : now;
  } else {
    const today = getKarachiTodayIso(now);
    const [todayRow] = await db
      .select()
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.employeeId, params.employeeId),
          eq(attendanceLogs.attendanceDate, today)
        )
      )
      .limit(1);

    if (todayRow?.checkOutAt) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CHECKED_OUT',
        error:
          'You have already checked out for this working day. Duplicate check-outs are not permitted.',
      };
    }

    existing = await findOpenAttendanceLog(params.employeeId, now);
    if (!existing || !existing.checkInAt) {
      return {
        ok: false,
        status: 400,
        code: 'NOT_CHECKED_IN',
        error: 'Cannot check out before checking in for today.',
      };
    }

    checkOutAt = now;
  }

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

  const { shiftEndAt } = resolveShiftWindow(
    existing.attendanceDate,
    existing.scheduledStart,
    existing.scheduledEnd
  );

  const { lateOffsetMinutes, effectiveLateMinutes, overtimeMinutes } =
    computeLateOffsetAndOvertime({
      lateMinutes: existing.lateMinutes ?? 0,
      checkOutAt,
      shiftEndAt,
    });

  // Mark lateness as compensated ('on_time') if extra post-shift work covers 100% of lateMinutes
  const nextStatus =
    existing.status === 'late' &&
    (existing.lateMinutes ?? 0) > 0 &&
    effectiveLateMinutes === 0
      ? 'on_time'
      : existing.status;

  const nextNotes =
    params.notes !== undefined && params.notes !== null
      ? existing.notes
        ? `${existing.notes}; ${params.notes}`
        : params.notes
      : existing.notes;

  const [updated] = await db
    .update(attendanceLogs)
    .set({
      checkOutAt,
      status: nextStatus,
      lateOffsetMinutes,
      overtimeMinutes,
      notes: nextNotes,
      updatedAt: now,
    })
    .where(eq(attendanceLogs.id, existing.id))
    .returning();

  return {
    ok: true,
    record: mapDbAttendanceToUi(updated),
    statusCode: 200,
  };
}
