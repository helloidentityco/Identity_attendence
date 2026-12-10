import { and, eq, gte, lte } from 'drizzle-orm';
import {
  attendanceLogs,
  autoAbsentRuns,
  companyOffDays,
  db,
  halfDayRequests,
  leaveRequests,
  users,
} from '@/db';
import {
  addDaysToIsoDate,
  getKarachiTodayIso,
  isValidIsoDate,
  KARACHI_TZ,
  timestampToKarachiIsoDate,
} from '@/lib/dbMappers';
import { DEFAULT_PAYROLL_SETTINGS } from '@/lib/payrollEngine';

export const AUTO_ABSENT_NOTE =
  'Auto-marked absent (no check-in by 11:59 PM PKT)';

export const AUTO_CASUAL_LEAVE_NOTE =
  'Auto-marked Casual Leave (1st monthly absence allowance)';

export type AutoAbsentTriggerSource = 'cron' | 'catchup' | 'manual_admin';

export interface AutoAbsentRunResult {
  targetDate: string;
  markedCount: number;
  casualLeaveMarkedCount: number;
  absentMarkedCount: number;
  skippedCount: number;
  markedEmployeeIds: string[];
  casualLeaveEmployeeIds: string[];
  alreadyProcessed: boolean;
  skipped?: boolean;
  reason?: 'already_processed' | 'non_working_day' | 'invalid_date';
}

const CATCH_UP_THROTTLE_MS = 60_000;
let lastCatchUpCheckedAtMs = 0;
let lastCatchUpKey = '';

/**
 * Evaluates whether YYYY-MM-DD is a working day using Mon–Sat working days
 * (only Sunday dow === 0 is default off) minus any configured holidays / company_off_days.
 */
export function isWorkingDayPkt(
  dateStr: string,
  offDates: Iterable<string> = DEFAULT_PAYROLL_SETTINGS.holidays
): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (dow === 0) {
    return false;
  }
  const offSet = new Set<string>();
  for (const h of DEFAULT_PAYROLL_SETTINGS.holidays) {
    if (h.trim()) offSet.add(h.trim());
  }
  for (const h of offDates) {
    if (h.trim()) offSet.add(h.trim());
  }
  return !offSet.has(dateStr);
}

/**
 * Returns the current date (YYYY-MM-DD) and 24h hour/minute in Asia/Karachi.
 */
export function getKarachiHourMinute(now: Date = new Date()): {
  datePkt: string;
  hour: number;
  minute: number;
} {
  const datePkt = getKarachiTodayIso(now);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const rawMinute = Number(
    parts.find((p) => p.type === 'minute')?.value ?? '0'
  );
  return {
    datePkt,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: rawMinute,
  };
}

/**
 * Resolves the target PKT date for scheduled cron triggers:
 * - At 23:50–23:59 PKT -> closes `datePkt` (today)
 * - At 00:00+ PKT (e.g. slight cron jitter past midnight) -> closes `datePkt - 1 day`
 */
export function resolveDefaultCronTargetDate(now: Date = new Date()): string {
  const { datePkt, hour, minute } = getKarachiHourMinute(now);
  if (hour === 23 && minute >= 50) {
    return datePkt;
  }
  return addDaysToIsoDate(datePkt, -1);
}

/**
 * Marks unexcused active employees on `targetDate` (1st monthly absence -> Casual Leave,
 * subsequent absences -> Absent). Safe & idempotent per date via `auto_absent_runs`.
 */
export async function runAutoAbsentForDate(
  targetDate: string,
  options?: {
    triggerSource?: AutoAbsentTriggerSource;
    force?: boolean;
    now?: Date;
  }
): Promise<AutoAbsentRunResult> {
  const triggerSource: AutoAbsentTriggerSource =
    options?.triggerSource ?? 'cron';
  const force = options?.force ?? false;
  const now = options?.now ?? new Date();

  if (!isValidIsoDate(targetDate)) {
    return {
      targetDate,
      markedCount: 0,
      casualLeaveMarkedCount: 0,
      absentMarkedCount: 0,
      skippedCount: 0,
      markedEmployeeIds: [],
      casualLeaveEmployeeIds: [],
      alreadyProcessed: false,
      skipped: true,
      reason: 'invalid_date',
    };
  }

  if (!force) {
    const [existingRun] = await db
      .select({ runDate: autoAbsentRuns.runDate })
      .from(autoAbsentRuns)
      .where(eq(autoAbsentRuns.runDate, targetDate))
      .limit(1);

    if (existingRun) {
      return {
        targetDate,
        markedCount: 0,
        casualLeaveMarkedCount: 0,
        absentMarkedCount: 0,
        skippedCount: 0,
        markedEmployeeIds: [],
        casualLeaveEmployeeIds: [],
        alreadyProcessed: true,
        skipped: true,
        reason: 'already_processed',
      };
    }
  }

  const matchingOffDays = await db
    .select({ offDate: companyOffDays.offDate })
    .from(companyOffDays)
    .where(eq(companyOffDays.offDate, targetDate));

  if (
    !isWorkingDayPkt(
      targetDate,
      matchingOffDays.map((o) => o.offDate)
    )
  ) {
    await db
      .insert(autoAbsentRuns)
      .values({
        runDate: targetDate,
        markedCount: 0,
        skippedCount: 0,
        triggerSource,
        processedAt: now,
      })
      .onConflictDoUpdate({
        target: autoAbsentRuns.runDate,
        set: {
          markedCount: 0,
          skippedCount: 0,
          triggerSource,
          processedAt: now,
        },
      });

    return {
      targetDate,
      markedCount: 0,
      casualLeaveMarkedCount: 0,
      absentMarkedCount: 0,
      skippedCount: 0,
      markedEmployeeIds: [],
      casualLeaveEmployeeIds: [],
      alreadyProcessed: false,
      skipped: true,
      reason: 'non_working_day',
    };
  }

  const monthPrefix = targetDate.slice(0, 7);
  const [yearNum, monthNum] = monthPrefix.split('-').map(Number);
  const lastDayOfMonth = new Date(
    Date.UTC(yearNum, monthNum, 0)
  ).getUTCDate();
  const monthStart = `${monthPrefix}-01`;
  const monthEnd = `${monthPrefix}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const [
    activeEmployees,
    existingLogs,
    approvedLeaves,
    approvedHalfDays,
    monthlyCasualAttendance,
    monthlyCasualLeaveRequests,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        shiftStart: users.shiftStart,
        shiftEnd: users.shiftEnd,
        joinDate: users.joinDate,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.role, 'employee'), eq(users.isActive, true))),
    db
      .select({ employeeId: attendanceLogs.employeeId })
      .from(attendanceLogs)
      .where(eq(attendanceLogs.attendanceDate, targetDate)),
    db
      .select({ employeeId: leaveRequests.employeeId })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.status, 'approved'),
          lte(leaveRequests.startDate, targetDate),
          gte(leaveRequests.endDate, targetDate)
        )
      ),
    db
      .select({ employeeId: halfDayRequests.employeeId })
      .from(halfDayRequests)
      .where(
        and(
          eq(halfDayRequests.status, 'approved'),
          eq(halfDayRequests.requestDate, targetDate)
        )
      ),
    db
      .select({ employeeId: attendanceLogs.employeeId })
      .from(attendanceLogs)
      .where(
        and(
          eq(attendanceLogs.status, 'paid_leave'),
          eq(attendanceLogs.leaveType, 'casual_leave'),
          gte(attendanceLogs.attendanceDate, monthStart),
          lte(attendanceLogs.attendanceDate, monthEnd)
        )
      ),
    db
      .select({ employeeId: leaveRequests.employeeId })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.status, 'approved'),
          eq(leaveRequests.leaveType, 'casual_leave'),
          lte(leaveRequests.startDate, monthEnd),
          gte(leaveRequests.endDate, monthStart)
        )
      ),
  ]);

  const existingLogSet = new Set(existingLogs.map((r) => r.employeeId));
  const approvedLeaveSet = new Set(approvedLeaves.map((r) => r.employeeId));
  const approvedHalfDaySet = new Set(
    approvedHalfDays.map((r) => r.employeeId)
  );
  const casualUsedThisMonthSet = new Set<string>([
    ...monthlyCasualAttendance.map((r) => r.employeeId),
    ...monthlyCasualLeaveRequests.map((r) => r.employeeId),
  ]);

  const markedEmployeeIds: string[] = [];
  const casualLeaveEmployeeIds: string[] = [];
  let absentMarkedCount = 0;
  let skippedCount = 0;

  for (const emp of activeEmployees) {
    const createdAtPkt =
      timestampToKarachiIsoDate(emp.createdAt) ?? emp.joinDate;
    if (targetDate < createdAtPkt || targetDate < emp.joinDate) {
      skippedCount += 1;
      continue;
    }

    if (
      existingLogSet.has(emp.id) ||
      approvedLeaveSet.has(emp.id) ||
      approvedHalfDaySet.has(emp.id)
    ) {
      skippedCount += 1;
      continue;
    }

    const useCasualLeave = !casualUsedThisMonthSet.has(emp.id);

    const inserted = await db
      .insert(attendanceLogs)
      .values({
        employeeId: emp.id,
        attendanceDate: targetDate,
        scheduledStart: emp.shiftStart,
        scheduledEnd: emp.shiftEnd,
        checkInAt: null,
        checkOutAt: null,
        status: useCasualLeave ? 'paid_leave' : 'absent',
        lateMinutes: 0,
        lateOffsetMinutes: 0,
        overtimeMinutes: 0,
        markedBy: 'admin',
        markedByUserId: null,
        leaveRequestId: null,
        leaveType: useCasualLeave ? 'casual_leave' : null,
        notes: useCasualLeave ? AUTO_CASUAL_LEAVE_NOTE : AUTO_ABSENT_NOTE,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: attendanceLogs.id });

    if (inserted.length > 0) {
      markedEmployeeIds.push(emp.id);
      if (useCasualLeave) {
        casualUsedThisMonthSet.add(emp.id);
        casualLeaveEmployeeIds.push(emp.id);
      } else {
        absentMarkedCount += 1;
      }
    } else {
      skippedCount += 1;
    }
  }

  await db
    .insert(autoAbsentRuns)
    .values({
      runDate: targetDate,
      markedCount: markedEmployeeIds.length,
      skippedCount,
      triggerSource,
      processedAt: now,
    })
    .onConflictDoUpdate({
      target: autoAbsentRuns.runDate,
      set: {
        markedCount: markedEmployeeIds.length,
        skippedCount,
        triggerSource,
        processedAt: now,
      },
    });

  return {
    targetDate,
    markedCount: markedEmployeeIds.length,
    casualLeaveMarkedCount: casualLeaveEmployeeIds.length,
    absentMarkedCount,
    skippedCount,
    markedEmployeeIds,
    casualLeaveEmployeeIds,
    alreadyProcessed: false,
  };
}

/**
 * Throttled catch-up check called on attendance/payroll reads so any missed
 * 11:59 PM PKT cron run for yesterday (or today if >= 23:59 PKT) executes once.
 */
export async function ensureAutoAbsentUpToDate(
  now: Date = new Date()
): Promise<void> {
  const { datePkt, hour, minute } = getKarachiHourMinute(now);
  const isAtOrAfterClosing = hour === 23 && minute >= 59;
  const cacheKey = `${datePkt}:${isAtOrAfterClosing ? 'after2359' : 'before2359'}`;

  if (
    cacheKey === lastCatchUpKey &&
    now.getTime() - lastCatchUpCheckedAtMs < CATCH_UP_THROTTLE_MS
  ) {
    return;
  }

  lastCatchUpKey = cacheKey;
  lastCatchUpCheckedAtMs = now.getTime();

  try {
    const yesterdayPkt = addDaysToIsoDate(datePkt, -1);
    await runAutoAbsentForDate(yesterdayPkt, {
      triggerSource: 'catchup',
      now,
    });

    if (isAtOrAfterClosing) {
      await runAutoAbsentForDate(datePkt, {
        triggerSource: 'catchup',
        now,
      });
    }
  } catch (err) {
    lastCatchUpCheckedAtMs = 0;
    console.error('[ensureAutoAbsentUpToDate] Error:', err);
  }
}
