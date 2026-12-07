import { and, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { attendanceLogs, db, users } from '@/db';
import {
  isValidHHMM,
  isValidIsoDate,
  isValidUuid,
  isValidYearMonth,
  mapDbAttendanceToUi,
  mapUiAttendanceStatusToDb,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { performCheckIn, performCheckOut } from '@/lib/attendanceService';
import { jsonNoStore, requireSession } from '@/lib/serverSession';
import { timeToMinutes } from '@/lib/timeUtils';
import { AttendanceStatus } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireSession(request);
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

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
    const auth = await requireSession(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      employeeId?: unknown;
      date?: unknown;
      customTime24?: unknown;
      graceMinutes?: unknown;
      status?: unknown;
      checkInTime?: unknown;
      checkOutTime?: unknown;
      notes?: unknown;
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
            'Direct check-in/check-out is disabled. Please scan the office QR code from your PC using your phone.',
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
    const uiStatus = body.status as AttendanceStatus;

    if (!isValidUuid(employeeId)) {
      return jsonNoStore({ error: 'Valid employeeId is required.' }, 400);
    }
    if (!isValidIsoDate(date)) {
      return jsonNoStore({ error: 'Date must use YYYY-MM-DD format.' }, 400);
    }

    const allowedManualStatuses: AttendanceStatus[] = [
      'On Time',
      'Late',
      'Absent',
      'Paid Leave',
      'Unpaid Leave',
    ];
    if (!allowedManualStatuses.includes(uiStatus)) {
      return jsonNoStore({ error: 'Invalid manual attendance status.' }, 400);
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
    const cleanNotes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim()
        : null;

    let checkInAt: Date | null = null;
    let checkOutAt: Date | null = null;
    let lateMinutes = 0;
    const dbStatus = mapUiAttendanceStatusToDb(uiStatus);

    if (uiStatus === 'On Time' || uiStatus === 'Late') {
      const checkInStr =
        typeof body.checkInTime === 'string' &&
        isValidHHMM(body.checkInTime.trim())
          ? body.checkInTime.trim()
          : scheduledStart;
      const checkOutStr =
        typeof body.checkOutTime === 'string' &&
        isValidHHMM(body.checkOutTime.trim())
          ? body.checkOutTime.trim()
          : body.checkOutTime === null
            ? null
            : scheduledEnd;

      checkInAt = toKarachiTimestamp(date, checkInStr);
      if (checkOutStr) {
        const candidateOut = toKarachiTimestamp(date, checkOutStr);
        if (candidateOut < checkInAt) {
          return jsonNoStore(
            { error: 'Check-out time must be later than check-in time.' },
            400
          );
        }
        checkOutAt = candidateOut;
      }

      if (uiStatus === 'Late') {
        lateMinutes = Math.max(
          0,
          timeToMinutes(checkInStr) - timeToMinutes(scheduledStart)
        );
      }
    }

    const defaultNote =
      uiStatus === 'Absent'
        ? 'Marked Absent by Admin'
        : uiStatus === 'On Time'
          ? 'Marked Present by Admin'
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
        markedBy: 'admin',
        markedByUserId: actor.id,
        leaveRequestId: null,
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
          markedBy: 'admin',
          markedByUserId: actor.id,
          leaveRequestId: null,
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
