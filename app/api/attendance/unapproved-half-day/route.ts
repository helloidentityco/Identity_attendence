import { and, eq, gte, isNull, lte, ne } from 'drizzle-orm';
import {
  attendanceLogs,
  db,
  halfDayRequests,
  qrAttendanceTokens,
  users,
} from '@/db';
import {
  getKarachiTodayIso,
  isValidHHMM,
  mapDbAttendanceToUi,
  resolveCheckoutTimestamp,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { jsonNoStore, requireSession } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

function getMonthBounds(monthPrefix: string): {
  monthStart: string;
  monthEnd: string;
} {
  const [y, m] = monthPrefix.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    monthStart: `${monthPrefix}-01`,
    monthEnd: `${monthPrefix}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function getTodayEligibility(employeeId: string, todayPkt: string) {
  const [[todayLog], [approvedHalfDay]] = await Promise.all([
    db
      .select()
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.employeeId, employeeId),
          eq(attendanceLogs.attendanceDate, todayPkt)
        )
      )
      .limit(1),
    db
      .select({ id: halfDayRequests.id })
      .from(halfDayRequests)
      .where(
        and(
          eq(halfDayRequests.employeeId, employeeId),
          eq(halfDayRequests.requestDate, todayPkt),
          eq(halfDayRequests.status, 'approved')
        )
      )
      .limit(1),
  ]);

  if (
    approvedHalfDay ||
    todayLog?.status === 'paid_half_day' ||
    todayLog?.status === 'unpaid_half_day'
  ) {
    return {
      eligibleToday: false,
      blockReason: "You're on Half Day today.",
    };
  }

  if (todayLog?.checkInAt && todayLog?.checkOutAt) {
    return {
      eligibleToday: false,
      blockReason: 'You have already completed your shift for today.',
    };
  }

  return { eligibleToday: true as const };
}

export async function GET(request: Request) {
  try {
    const auth = await requireSession(request);
    if (auth.response) return auth.response;
    const actor = auth.user;

    if (actor.role !== 'employee') {
      return jsonNoStore(
        { error: 'Only employee accounts can access this endpoint.' },
        403
      );
    }

    const todayPkt = getKarachiTodayIso();
    const monthPrefix = todayPkt.slice(0, 7);
    const { monthStart, monthEnd } = getMonthBounds(monthPrefix);

    const [priorRows, eligibility] = await Promise.all([
      db
        .select({ id: attendanceLogs.id })
        .from(attendanceLogs)
        .where(
          and(
            eq(attendanceLogs.employeeId, actor.id),
            eq(attendanceLogs.isUnapprovedHalfDay, true),
            gte(attendanceLogs.attendanceDate, monthStart),
            lte(attendanceLogs.attendanceDate, monthEnd),
            ne(attendanceLogs.attendanceDate, todayPkt)
          )
        ),
      getTodayEligibility(actor.id, todayPkt),
    ]);

    const usedThisMonth = priorRows.length;

    return jsonNoStore({
      month: monthPrefix,
      usedThisMonth,
      freeAllowance: 1,
      willTriggerDeduction: usedThisMonth >= 1,
      eligibleToday: eligibility.eligibleToday,
      blockReason: eligibility.blockReason,
    });
  } catch (err) {
    console.error('[GET /api/attendance/unapproved-half-day] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to check unapproved half-day allowance: ${err.message}`
            : 'Failed to check unapproved half-day allowance.',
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
        { error: 'Only employee accounts can start an unapproved half day.' },
        403
      );
    }

    const body = (await request.json().catch(() => null)) as {
      startTime?: unknown;
      endTime?: unknown;
      reason?: unknown;
      acknowledgedPenalty?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const startTime =
      typeof body.startTime === 'string' ? body.startTime.trim() : '';
    const endTime =
      typeof body.endTime === 'string' ? body.endTime.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const acknowledgedPenalty = body.acknowledgedPenalty === true;

    if (!isValidHHMM(startTime) || !isValidHHMM(endTime)) {
      return jsonNoStore(
        { error: 'From Time and To Time must use 24-hour HH:mm format.' },
        400
      );
    }

    if (startTime === endTime) {
      return jsonNoStore(
        { error: 'From Time and To Time cannot be the same.' },
        400
      );
    }

    if (!reason) {
      return jsonNoStore(
        { error: 'Please provide a brief reason for taking a Half Day.' },
        400
      );
    }

    const now = new Date();
    const todayPkt = getKarachiTodayIso(now);
    const monthPrefix = todayPkt.slice(0, 7);
    const { monthStart, monthEnd } = getMonthBounds(monthPrefix);

    const eligibility = await getTodayEligibility(actor.id, todayPkt);
    if (!eligibility.eligibleToday) {
      return jsonNoStore(
        {
          error: eligibility.blockReason,
          code: 'NOT_ELIGIBLE_TODAY',
        },
        409
      );
    }

    const priorUnapprovedRows = await db
      .select({ id: attendanceLogs.id })
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.employeeId, actor.id),
          eq(attendanceLogs.isUnapprovedHalfDay, true),
          gte(attendanceLogs.attendanceDate, monthStart),
          lte(attendanceLogs.attendanceDate, monthEnd),
          ne(attendanceLogs.attendanceDate, todayPkt)
        )
      );

    const usedThisMonth = priorUnapprovedRows.length;

    if (usedThisMonth >= 1 && !acknowledgedPenalty) {
      const nextCount = usedThisMonth + 1;
      const totalDaysCut = (nextCount * 0.5).toFixed(1).replace(/\.0$/, '');
      const warningMessage =
        usedThisMonth === 1
          ? "Warning: You have already used your 1 allowed Unapproved Half Day this month. Today will be marked as Unpaid, and combined with your previous unapproved half day, 1 full day's salary will be deducted."
          : `Warning: You have already used ${usedThisMonth} Unapproved Half Days this month. Today will be marked as Unpaid, bringing your unapproved half-day deduction this month to ${totalDaysCut} full days.`;

      return jsonNoStore(
        {
          error: warningMessage,
          code: 'PENALTY_ACK_REQUIRED',
          usedThisMonth,
        },
        409
      );
    }

    const [employee] = await db
      .select({ shiftStart: users.shiftStart, shiftEnd: users.shiftEnd })
      .from(users)
      .where(eq(users.id, actor.id))
      .limit(1);

    const scheduledStart = employee?.shiftStart ?? '09:00';
    const scheduledEnd = employee?.shiftEnd ?? '17:00';
    const checkInAt = toKarachiTimestamp(todayPkt, startTime);
    const checkOutAt = resolveCheckoutTimestamp(todayPkt, checkInAt, endTime);

    const isPaidAllowance = usedThisMonth === 0;
    const dbStatus = isPaidAllowance ? 'paid_half_day' : 'unpaid_half_day';
    const noteText = isPaidAllowance
      ? `Unapproved Half Day: ${reason}`
      : `Unapproved Half Day (Unpaid): ${reason}`;

    const [saved] = await db
      .insert(attendanceLogs)
      .values({
        employeeId: actor.id,
        attendanceDate: todayPkt,
        scheduledStart,
        scheduledEnd,
        checkInAt,
        checkOutAt,
        status: dbStatus,
        lateMinutes: 0,
        lateOffsetMinutes: 0,
        overtimeMinutes: 0,
        markedBy: 'self',
        markedByUserId: actor.id,
        leaveRequestId: null,
        leaveType: null,
        isUnapprovedHalfDay: true,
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
          status: dbStatus,
          lateMinutes: 0,
          lateOffsetMinutes: 0,
          overtimeMinutes: 0,
          markedBy: 'self',
          markedByUserId: actor.id,
          leaveRequestId: null,
          leaveType: null,
          isUnapprovedHalfDay: true,
          notes: noteText,
          updatedAt: now,
        },
      })
      .returning();

    // On 2nd+ unapproved half day in the same month, mark earlier free unapproved row(s) as unpaid too
    if (usedThisMonth >= 1) {
      await db
        .update(attendanceLogs)
        .set({
          status: 'unpaid_half_day',
          updatedAt: now,
        })
        .where(
          and(
            eq(attendanceLogs.employeeId, actor.id),
            eq(attendanceLogs.isUnapprovedHalfDay, true),
            gte(attendanceLogs.attendanceDate, monthStart),
            lte(attendanceLogs.attendanceDate, monthEnd),
            ne(attendanceLogs.attendanceDate, todayPkt)
          )
        );
    }

    // Revoke any active unused QR tokens for this employee
    await db
      .update(qrAttendanceTokens)
      .set({ revokedAt: now })
      .where(
        and(
          eq(qrAttendanceTokens.employeeId, actor.id),
          isNull(qrAttendanceTokens.usedAt),
          isNull(qrAttendanceTokens.revokedAt)
        )
      );

    return jsonNoStore({
      record: mapDbAttendanceToUi(saved),
      usedThisMonthAfter: usedThisMonth + 1,
      triggeredCombinedDeduction: usedThisMonth >= 1,
      message: isPaidAllowance
        ? 'Unapproved Half Day started (1st monthly allowance — 0 deduction).'
        : 'Unpaid Unapproved Half Day recorded.',
    });
  } catch (err) {
    console.error('[POST /api/attendance/unapproved-half-day] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to record unapproved half day: ${err.message}`
            : 'Failed to record unapproved half day.',
      },
      500
    );
  }
}
