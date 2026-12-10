import { and, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { attendanceLogs, db, users } from '@/db';
import {
  computeArrivalLateMinutes,
  computeLateOffsetAndOvertime,
  isValidHHMM,
  isValidIsoDate,
  isValidUuid,
  isValidYearMonth,
  mapDbAttendanceToUi,
  mapDbLeaveTypeToUi,
  mapUiAttendanceStatusToDb,
  parseLeaveTypeInput,
  resolveCheckoutTimestamp,
  resolveShiftWindow,
  toKarachiTimestamp,
  type DbLeaveType,
} from '@/lib/dbMappers';
import { performCheckIn, performCheckOut } from '@/lib/attendanceService';
import { ensureAutoAbsentUpToDate } from '@/lib/autoAbsentService';
import { jsonNoStore, requireHrAccess } from '@/lib/serverSession';
import { AttendanceStatus } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireHrAccess(request);
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

    await ensureAutoAbsentUpToDate();

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month')?.trim();
    const dateParam = url.searchParams.get('date')?.trim();
    const employeeIdParam = url.searchParams.get('employeeId')?.trim();

    const conditions: SQL[] = [];

    if (sessionUser.role === 'employee') {
      // Strict RBAC: employees can only view their own attendance records
      if (employeeIdParam && employeeIdParam !== sessionUser.id) {
        return jsonNoStore(
          { error: 'Forbidden: employees can only view their own attendance.' },
          403
        );
      }
      conditions.push(eq(attendanceLogs.employeeId, sessionUser.id));
    } else if (employeeIdParam) {
      if (!isValidUuid(employeeIdParam)) {
        return jsonNoStore({ error: 'Invalid employeeId filter.' }, 400);
      }
      conditions.push(eq(attendanceLogs.employeeId, employeeIdParam));
    }

    if (dateParam) {
      if (!isValidIsoDate(dateParam)) {
        return jsonNoStore(
          { error: 'date query parameter must use YYYY-MM-DD format.' },
          400
        );
      }
      conditions.push(eq(attendanceLogs.attendanceDate, dateParam));
    } else if (monthParam) {
      if (!isValidYearMonth(monthParam)) {
        return jsonNoStore(
          { error: 'month query parameter must use YYYY-MM format.' },
          400
        );
      }
      const [y, m] = monthParam.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      const startIso = `${monthParam}-01`;
      const endIso = `${monthParam}-${String(lastDay).padStart(2, '0')}`;
      conditions.push(gte(attendanceLogs.attendanceDate, startIso));
      conditions.push(lte(attendanceLogs.attendanceDate, endIso));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(attendanceLogs)
            .where(and(...conditions))
            .orderBy(
              desc(attendanceLogs.attendanceDate),
              desc(attendanceLogs.createdAt)
            )
        : await db
            .select()
            .from(attendanceLogs)
            .orderBy(
              desc(attendanceLogs.attendanceDate),
              desc(attendanceLogs.createdAt)
            );

    return jsonNoStore({
      records: rows.map(mapDbAttendanceToUi),
    });
  } catch (err) {
    console.error('[GET /api/attendance] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load attendance logs: ${err.message}`
            : 'Failed to load attendance logs.',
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
      action?: unknown;
      employeeId?: unknown;
      date?: unknown;
      customTime24?: unknown;
      graceMinutes?: unknown;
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

    const action = body.action;
    if (action !== 'checkIn' && action !== 'checkOut' && action !== 'manual') {
      return jsonNoStore(
        { error: 'Action must be "checkIn", "checkOut", or "manual".' },
        400
      );
    }

    // -----------------------------------------------------------------------
    // Block direct employee check-in / check-out (QR + 50m geofence required)
    // -----------------------------------------------------------------------
    if (
      actor.role === 'employee' &&
      (action === 'checkIn' || action === 'checkOut')
    ) {
      return jsonNoStore(
        {
          error:
            'Direct unverified check-in/check-out is disabled. Please scan the office QR code or verify your office location.',
          code: 'QR_VERIFICATION_REQUIRED',
        },
        403
      );
    }

    // -----------------------------------------------------------------------
    // 1. Admin Check-In (delegates to shared attendanceService)
    // -----------------------------------------------------------------------
    if (action === 'checkIn') {
      const targetEmployeeId =
        typeof body.employeeId === 'string' ? body.employeeId.trim() : '';

      const result = await performCheckIn({
        employeeId: targetEmployeeId,
        actorId: actor.id,
        actorRole: 'admin',
        attendanceDate:
          typeof body.date === 'string' ? body.date.trim() : undefined,
        customTime24:
          typeof body.customTime24 === 'string'
            ? body.customTime24.trim()
            : undefined,
        graceMinutes:
          typeof body.graceMinutes === 'number' ? body.graceMinutes : undefined,
      });

      if (!result.ok) {
        return jsonNoStore({ error: result.error, code: result.code }, result.status);
      }

      return jsonNoStore({ record: result.record }, result.statusCode);
    }

    // -----------------------------------------------------------------------
    // 2. Admin Check-Out (delegates to shared attendanceService)
    // -----------------------------------------------------------------------
    if (action === 'checkOut') {
      const targetEmployeeId =
        typeof body.employeeId === 'string' ? body.employeeId.trim() : '';

      const result = await performCheckOut({
        employeeId: targetEmployeeId,
        actorRole: 'admin',
        attendanceDate:
          typeof body.date === 'string' ? body.date.trim() : undefined,
        customTime24:
          typeof body.customTime24 === 'string'
            ? body.customTime24.trim()
            : undefined,
      });

      if (!result.ok) {
        return jsonNoStore({ error: result.error, code: result.code }, result.status);
      }

      return jsonNoStore({ record: result.record }, result.statusCode);
    }

    // -----------------------------------------------------------------------
    // 3. Admin Manual Attendance Mark / Upsert (Present / Late / Absent / Leave)
    // -----------------------------------------------------------------------
    if (actor.role !== 'admin') {
      return jsonNoStore(
        { error: 'Forbidden: only administrators can mark manual attendance.' },
        403
      );
    }

    const employeeId =
      typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    const rawStatus = typeof body.status === 'string' ? body.status.trim() : '';

    let uiStatus: AttendanceStatus | null = null;
    if (rawStatus === 'Present' || rawStatus === 'On Time') {
      uiStatus = 'On Time';
    } else if (rawStatus === 'Leave') {
      uiStatus = body.payType === 'unpaid' ? 'Unpaid Leave' : 'Paid Leave';
    } else if (rawStatus === 'Half Day' || rawStatus === 'Half-Day') {
      uiStatus =
        body.payType === 'unpaid' ? 'Unpaid Half Day' : 'Paid Half Day';
    } else if (
      rawStatus === 'Late' ||
      rawStatus === 'Absent' ||
      rawStatus === 'Paid Leave' ||
      rawStatus === 'Unpaid Leave' ||
      rawStatus === 'Paid Half Day' ||
      rawStatus === 'Unpaid Half Day'
    ) {
      uiStatus = rawStatus;
    }

    if (!isValidUuid(employeeId)) {
      return jsonNoStore({ error: 'Valid employeeId is required.' }, 400);
    }
    if (!isValidIsoDate(date)) {
      return jsonNoStore({ error: 'Date must use YYYY-MM-DD format.' }, 400);
    }

    if (!uiStatus) {
      return jsonNoStore({ error: 'Invalid manual attendance status.' }, 400);
    }

    const isLeaveStatus =
      uiStatus === 'Paid Leave' || uiStatus === 'Unpaid Leave';
    let parsedLeaveType: DbLeaveType | null = null;
    if (isLeaveStatus) {
      parsedLeaveType = parseLeaveTypeInput(body.leaveType);
      if (!parsedLeaveType) {
        return jsonNoStore(
          {
            error:
              'Please select a valid Leave Type (Annual Leave, Sick Leave, Personal Leave, or Emergency Leave).',
          },
          400
        );
      }
    }

    const [employee] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, employeeId), eq(users.role, 'employee')))
      .limit(1);

    if (!employee) {
      return jsonNoStore({ error: 'Employee not found.' }, 404);
    }

    const [existing] = await db
      .select()
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.employeeId, employeeId),
          eq(attendanceLogs.attendanceDate, date)
        )
      )
      .limit(1);

    const scheduledStart = existing?.scheduledStart ?? employee.shiftStart;
    const scheduledEnd = existing?.scheduledEnd ?? employee.shiftEnd;
    const rawNoteInput =
      typeof body.notes === 'string'
        ? body.notes
        : typeof body.note === 'string'
          ? body.note
          : '';
    const cleanNotes = rawNoteInput.trim() ? rawNoteInput.trim() : null;

    const isHalfDayStatus =
      uiStatus === 'Paid Half Day' || uiStatus === 'Unpaid Half Day';

    let checkInAt: Date | null = null;
    let checkOutAt: Date | null = null;
    let lateMinutes = 0;
    let lateOffsetMinutes = 0;
    let overtimeMinutes = 0;
    let dbStatus = mapUiAttendanceStatusToDb(uiStatus);

    if (isHalfDayStatus) {
      const fromStr =
        typeof body.checkInTime === 'string' ? body.checkInTime.trim() : '';
      const toStr =
        typeof body.checkOutTime === 'string' ? body.checkOutTime.trim() : '';

      if (!isValidHHMM(fromStr) || !isValidHHMM(toStr)) {
        return jsonNoStore(
          {
            error:
              'Half Day requires valid From and To times in 24-hour HH:mm format.',
          },
          400
        );
      }
      if (fromStr === toStr) {
        return jsonNoStore(
          { error: 'Half Day To time must differ from From time.' },
          400
        );
      }

      checkInAt = toKarachiTimestamp(date, fromStr);
      checkOutAt = resolveCheckoutTimestamp(date, checkInAt, toStr);
      lateMinutes = 0;
      lateOffsetMinutes = 0;
      overtimeMinutes = 0;
    } else if (uiStatus === 'On Time' || uiStatus === 'Late') {
      const checkInStr =
        typeof body.checkInTime === 'string' &&
        isValidHHMM(body.checkInTime.trim())
          ? body.checkInTime.trim()
          : scheduledStart;
      const checkOutStr =
        typeof body.checkOutTime === 'string' &&
        isValidHHMM(body.checkOutTime.trim())
          ? body.checkOutTime.trim()
          : body.checkOutTime === null || body.checkOutTime === ''
            ? null
            : scheduledEnd;

      checkInAt = toKarachiTimestamp(date, checkInStr);
      if (checkOutStr) {
        checkOutAt = resolveCheckoutTimestamp(date, checkInAt, checkOutStr);
      }

      const { shiftStartAt, shiftEndAt } = resolveShiftWindow(
        date,
        scheduledStart,
        scheduledEnd
      );

      // Evaluate lateness from checkInAt vs shiftStartAt with per-employee graceMinutes applied
      lateMinutes = computeArrivalLateMinutes(
        checkInAt,
        shiftStartAt,
        employee.graceMinutes ?? 0
      );
      dbStatus = lateMinutes > 0 ? 'late' : 'on_time';

      if (checkOutAt) {
        const calc = computeLateOffsetAndOvertime({
          attendanceDate: date,
          lateMinutes,
          checkOutAt,
          shiftEndAt,
        });
        lateOffsetMinutes = calc.lateOffsetMinutes;
        overtimeMinutes = calc.overtimeMinutes;
        if (
          dbStatus === 'late' &&
          lateMinutes > 0 &&
          calc.effectiveLateMinutes === 0
        ) {
          dbStatus = 'covered';
        }
      }
    }

    const defaultNote =
      uiStatus === 'Absent'
        ? 'Marked Absent by Admin'
        : uiStatus === 'Paid Half Day'
          ? 'Marked Paid Half Day by Admin'
          : uiStatus === 'Unpaid Half Day'
            ? 'Marked Unpaid Half Day by Admin'
            : uiStatus === 'On Time' || uiStatus === 'Late'
              ? dbStatus === 'covered'
                ? 'Marked Late Covered by Admin'
                : dbStatus === 'late'
                  ? 'Marked Late by Admin'
                  : 'Marked Present by Admin'
              : isLeaveStatus && parsedLeaveType
                ? `${mapDbLeaveTypeToUi(parsedLeaveType)} (${uiStatus})`
                : null;

    const now = new Date();
    const [saved] = await db
      .insert(attendanceLogs)
      .values({
        employeeId: employee.id,
        attendanceDate: date,
        scheduledStart,
        scheduledEnd,
        checkInAt,
        checkOutAt,
        status: dbStatus,
        lateMinutes,
        lateOffsetMinutes,
        overtimeMinutes,
        markedBy: 'admin',
        markedByUserId: actor.id,
        leaveRequestId: null,
        leaveType: isLeaveStatus ? parsedLeaveType : null,
        isUnapprovedHalfDay: false,
        notes: cleanNotes ?? defaultNote,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [attendanceLogs.employeeId, attendanceLogs.attendanceDate],
        set: {
          scheduledStart,
          scheduledEnd,
          checkInAt,
          checkOutAt,
          status: dbStatus,
          lateMinutes,
          lateOffsetMinutes,
          overtimeMinutes,
          markedBy: 'admin',
          markedByUserId: actor.id,
          leaveRequestId: null,
          leaveType: isLeaveStatus ? parsedLeaveType : null,
          isUnapprovedHalfDay: false,
          notes: cleanNotes ?? defaultNote,
          updatedAt: now,
        },
      })
      .returning();

    return jsonNoStore({ record: mapDbAttendanceToUi(saved) }, 200);
  } catch (err) {
    console.error('[POST /api/attendance] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to save attendance: ${err.message}`
            : 'Failed to save attendance.',
      },
      500
    );
  }
}
