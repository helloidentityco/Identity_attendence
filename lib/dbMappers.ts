import {
  type AttendanceLogRecord,
  type CompanyOffDayRecord,
  type HalfDayRequestRecord,
  type LeaveRequestRecord,
  type PayrollRecord,
  type UserRecord,
} from '@/db';
import {
  AttendanceRecord,
  AttendanceStatus,
  CompanyOffDay,
  CurrentUser,
  Employee,
  HalfDayRequest,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
} from '@/types';
import { PayrollSlipStatus } from '@/lib/payrollEngine';
import { timeToMinutes } from '@/lib/timeUtils';

export const KARACHI_TZ = 'Asia/Karachi';
export const KARACHI_OFFSET = '+05:00';

// ---------------------------------------------------------------------------
// Input Validators
// ---------------------------------------------------------------------------

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const YEAR_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isValidIsoDate(value: string): boolean {
  return ISO_DATE_REGEX.test(value);
}

export function isValidYearMonth(value: string): boolean {
  return YEAR_MONTH_REGEX.test(value);
}

export function isValidHHMM(value: string): boolean {
  return HHMM_REGEX.test(value);
}

export function isValidCloudinaryUrl(value: string): boolean {
  if (!value || value.length > 1000) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'res.cloudinary.com'
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Asia/Karachi Date & Timestamp Helpers
// ---------------------------------------------------------------------------

export function getKarachiTodayIso(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getKarachiTime24(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const h = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
  const m = (parts.find((p) => p.type === 'minute')?.value ?? '00').padStart(
    2,
    '0'
  );
  return `${h}:${m}`;
}

export function toKarachiTimestamp(isoDate: string, hhmm: string): Date {
  return new Date(`${isoDate}T${hhmm}:00${KARACHI_OFFSET}`);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Resolves exact shift start and end Date timestamps in Asia/Karachi (UTC+05:00).
 * When scheduledEnd is '00:00', '24:00', or <= scheduledStart (overnight shift),
 * shiftEndAt resolves to attendanceDate + 1 day.
 */
export function resolveShiftWindow(
  attendanceDate: string,
  scheduledStart: string,
  scheduledEnd: string
): { shiftStartAt: Date; shiftEndAt: Date } {
  const shiftStartAt = toKarachiTimestamp(attendanceDate, scheduledStart);
  const startMins = timeToMinutes(scheduledStart);
  const endMins = timeToMinutes(scheduledEnd);
  const crossesMidnight =
    scheduledEnd === '00:00' ||
    scheduledEnd === '24:00' ||
    endMins <= startMins;

  const endDate = crossesMidnight
    ? addDaysToIsoDate(attendanceDate, 1)
    : attendanceDate;
  const normalizedEndHHMM = scheduledEnd === '24:00' ? '00:00' : scheduledEnd;
  const shiftEndAt = toKarachiTimestamp(endDate, normalizedEndHHMM);

  return { shiftStartAt, shiftEndAt };
}

/**
 * Resolves an HH:mm checkout time string relative to attendanceDate and checkInAt,
 * rolling over to attendanceDate + 1 day if the HH:mm falls earlier than checkInAt.
 */
export function resolveCheckoutTimestamp(
  attendanceDate: string,
  checkInAt: Date | null,
  checkOutHHMM: string
): Date {
  const sameDay = toKarachiTimestamp(attendanceDate, checkOutHHMM);
  if (checkInAt && sameDay.getTime() < checkInAt.getTime()) {
    return toKarachiTimestamp(
      addDaysToIsoDate(attendanceDate, 1),
      checkOutHHMM
    );
  }
  return sameDay;
}

/**
 * Computes elapsed hours worked directly from check-in and check-out Date timestamps.
 */
export function computeHoursWorkedFromTimestamps(
  checkInAt: Date | string | null | undefined,
  checkOutAt: Date | string | null | undefined
): number {
  if (!checkInAt || !checkOutAt) return 0;
  const inDate = checkInAt instanceof Date ? checkInAt : new Date(checkInAt);
  const outDate = checkOutAt instanceof Date ? checkOutAt : new Date(checkOutAt);
  const diffMs = outDate.getTime() - inDate.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 0;
  return Number((diffMs / 3_600_000).toFixed(2));
}

/**
 * Computes arrival late minutes with per-employee grace time applied.
 * Returns 0 if raw arrival delay <= graceMinutes; otherwise returns rawLateMinutes.
 */
export function computeArrivalLateMinutes(
  checkInAt: Date,
  shiftStartAt: Date,
  graceMinutes = 0
): number {
  const grace = Number.isFinite(graceMinutes)
    ? Math.max(0, Math.floor(graceMinutes))
    : 0;
  const rawLateMinutes = Math.max(
    0,
    Math.floor((checkInAt.getTime() - shiftStartAt.getTime()) / 60000)
  );
  return rawLateMinutes <= grace ? 0 : rawLateMinutes;
}

/**
 * Applies post-midnight (12:00 AM PKT+) minutes — or post-shiftEndAt if shift ends
 * after midnight — to cover check-in lateness first, then credits remaining minutes as overtime.
 */
export function computeLateOffsetAndOvertime(params: {
  attendanceDate: string;
  lateMinutes: number;
  checkOutAt: Date;
  shiftEndAt: Date;
}): {
  extraMinutes: number;
  lateOffsetMinutes: number;
  effectiveLateMinutes: number;
  overtimeMinutes: number;
} {
  const lateMins = Math.max(0, Math.floor(params.lateMinutes || 0));
  const midnightBoundaryAt = toKarachiTimestamp(
    addDaysToIsoDate(params.attendanceDate, 1),
    '00:00'
  );
  const overtimeStartAt = new Date(
    Math.max(midnightBoundaryAt.getTime(), params.shiftEndAt.getTime())
  );
  const extraMinutes = Math.max(
    0,
    Math.floor(
      (params.checkOutAt.getTime() - overtimeStartAt.getTime()) / 60000
    )
  );
  const lateOffsetMinutes = Math.min(lateMins, extraMinutes);
  const effectiveLateMinutes = Math.max(0, lateMins - lateOffsetMinutes);
  const overtimeMinutes = Math.max(0, extraMinutes - lateOffsetMinutes);

  return {
    extraMinutes,
    lateOffsetMinutes,
    effectiveLateMinutes,
    overtimeMinutes,
  };
}

export function timestampToKarachiHHMM(
  ts: Date | string | null | undefined
): string | null {
  if (!ts) return null;
  const date = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return null;
  return getKarachiTime24(date);
}

export function timestampToKarachiIsoDate(
  ts: Date | string | null | undefined
): string | undefined {
  if (!ts) return undefined;
  const date = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return undefined;
  return getKarachiTodayIso(date);
}

/**
 * Expands inclusive YYYY-MM-DD leave date range into business days (Mon-Fri),
 * falling back to all calendar days when the range is weekend-only.
 */
export function expandLeaveDates(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  if (end < start) return [];

  const businessDays: string[] = [];
  const allDays: string[] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const iso = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`;
    allDays.push(iso);
    const dow = cursor.getUTCDay();
    if (dow !== 0) {
      businessDays.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return businessDays.length > 0 ? businessDays : allDays;
}

// ---------------------------------------------------------------------------
// User & Employee Mappers
// ---------------------------------------------------------------------------

export function mapDbUserToCurrentUser(row: UserRecord): CurrentUser {
  if (row.role === 'admin') {
    return {
      role: 'admin',
      email: row.email,
      name: row.name || 'HR Administrator',
    };
  }
  if (row.role === 'manager') {
    return {
      role: 'manager',
      managerId: row.id,
      email: row.email,
      name: row.name || 'Office Manager',
    };
  }
  return {
    role: 'employee',
    employeeId: row.id,
    email: row.email,
    name: row.name,
    graceMinutes: row.graceMinutes ?? 0,
  };
}

export function mapDbUserToEmployee(
  row: UserRecord,
  includeSalary: boolean
): Employee {
  return {
    id: row.id,
    employeeCode: row.employeeCode ?? 'EMP-000',
    name: row.name,
    email: row.email,
    // Never expose password hashes or salts to the client
    passwordSalt: '',
    passwordHash: '',
    department: row.department ?? '',
    designation: row.designation,
    monthlyBaseSalary: includeSalary ? Number(row.monthlyBaseSalary) || 0 : 0,
    schedule: {
      startTime: row.shiftStart,
      endTime: row.shiftEnd,
    },
    graceMinutes: row.graceMinutes ?? 0,
    status: row.isActive ? 'Active' : 'Inactive',
    joinDate: row.joinDate,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl ?? null,
    avatarPublicId: row.avatarPublicId ?? null,
  };
}

// ---------------------------------------------------------------------------
// Attendance Mappers
// ---------------------------------------------------------------------------

export type DbAttendanceStatus =
  | 'on_time'
  | 'late'
  | 'covered'
  | 'absent'
  | 'paid_leave'
  | 'unpaid_leave'
  | 'paid_half_day'
  | 'unpaid_half_day';

export function mapDbAttendanceStatusToUi(
  status: DbAttendanceStatus
): AttendanceStatus {
  switch (status) {
    case 'on_time':
      return 'On Time';
    case 'late':
      return 'Late';
    case 'covered':
      return 'Late Covered';
    case 'absent':
      return 'Absent';
    case 'paid_leave':
      return 'Paid Leave';
    case 'unpaid_leave':
      return 'Unpaid Leave';
    case 'paid_half_day':
      return 'Paid Half Day';
    case 'unpaid_half_day':
      return 'Unpaid Half Day';
  }
}

export function mapUiAttendanceStatusToDb(
  status: AttendanceStatus
): DbAttendanceStatus {
  switch (status) {
    case 'On Time':
      return 'on_time';
    case 'Late':
      return 'late';
    case 'Late Covered':
      return 'covered';
    case 'Absent':
      return 'absent';
    case 'Paid Leave':
      return 'paid_leave';
    case 'Unpaid Leave':
      return 'unpaid_leave';
    case 'Paid Half Day':
    case 'Half-Day':
      return 'paid_half_day';
    case 'Unpaid Half Day':
      return 'unpaid_half_day';
  }
}

export function mapDbAttendanceToUi(row: AttendanceLogRecord): AttendanceRecord {
  const checkInTime = timestampToKarachiHHMM(row.checkInAt);
  const checkOutTime = timestampToKarachiHHMM(row.checkOutAt);
  const checkOutIsoDate = timestampToKarachiIsoDate(row.checkOutAt);
  const hoursWorked = computeHoursWorkedFromTimestamps(
    row.checkInAt,
    row.checkOutAt
  );
  const lateMinutes = row.lateMinutes ?? 0;
  const lateOffsetMinutes = row.lateOffsetMinutes ?? 0;
  const effectiveLateMinutes = Math.max(0, lateMinutes - lateOffsetMinutes);
  const overtimeMinutes = row.overtimeMinutes ?? 0;

  return {
    id: row.id,
    employeeId: row.employeeId,
    date: row.attendanceDate,
    scheduledStart: row.scheduledStart,
    scheduledEnd: row.scheduledEnd,
    checkInTime,
    checkOutTime,
    status: mapDbAttendanceStatusToUi(row.status),
    leaveType: row.leaveType ? mapDbLeaveTypeToUi(row.leaveType) : null,
    lateMinutes,
    lateOffsetMinutes,
    effectiveLateMinutes,
    overtimeMinutes,
    isNextDayCheckout: Boolean(
      checkOutIsoDate && checkOutIsoDate > row.attendanceDate
    ),
    isUnapprovedHalfDay: Boolean(row.isUnapprovedHalfDay),
    hoursWorked,
    notes: row.notes ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Leave Request Mappers
// ---------------------------------------------------------------------------

export type DbLeaveType =
  | 'annual_leave'
  | 'sick_leave'
  | 'personal_leave'
  | 'emergency_leave'
  | 'casual_leave';

export function mapDbLeaveTypeToUi(leaveType: DbLeaveType): LeaveType {
  switch (leaveType) {
    case 'annual_leave':
      return 'Annual Leave';
    case 'sick_leave':
      return 'Sick Leave';
    case 'personal_leave':
      return 'Personal Leave';
    case 'emergency_leave':
      return 'Emergency Leave';
    case 'casual_leave':
      return 'Casual Leave';
  }
}

export function mapUiLeaveTypeToDb(leaveType: LeaveType): DbLeaveType | null {
  switch (leaveType) {
    case 'Annual Leave':
      return 'annual_leave';
    case 'Sick Leave':
      return 'sick_leave';
    case 'Personal Leave':
      return 'personal_leave';
    case 'Emergency Leave':
      return 'emergency_leave';
    case 'Casual Leave':
      return 'casual_leave';
    default:
      return null;
  }
}

export function parseLeaveTypeInput(raw: unknown): DbLeaveType | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  switch (normalized) {
    case 'annual leave':
    case 'annual_leave':
    case 'annual':
      return 'annual_leave';
    case 'sick leave':
    case 'sick_leave':
    case 'sick':
      return 'sick_leave';
    case 'personal leave':
    case 'personal_leave':
    case 'personal':
      return 'personal_leave';
    case 'emergency leave':
    case 'emergency_leave':
    case 'emergency':
      return 'emergency_leave';
    case 'casual leave':
    case 'casual_leave':
    case 'casual':
      return 'casual_leave';
    default:
      return null;
  }
}

export function mapDbLeaveStatusToUi(
  status: 'pending' | 'approved' | 'rejected',
  payType: 'paid' | 'unpaid' | null
): LeaveStatus {
  if (status === 'pending') return 'Pending';
  if (status === 'rejected') return 'Rejected';
  return payType === 'unpaid' ? 'Approved - Unpaid' : 'Approved - Paid';
}

export function mapUiLeaveDecisionToDb(
  decision: Exclude<LeaveStatus, 'Pending'>
): { status: 'approved' | 'rejected'; payType: 'paid' | 'unpaid' | null } | null {
  switch (decision) {
    case 'Approved - Paid':
      return { status: 'approved', payType: 'paid' };
    case 'Approved - Unpaid':
      return { status: 'approved', payType: 'unpaid' };
    case 'Rejected':
      return { status: 'rejected', payType: null };
    default:
      return null;
  }
}

export function mapDbLeaveToUi(row: LeaveRequestRecord): LeaveRequest {
  return {
    id: row.id,
    employeeId: row.employeeId,
    leaveType: mapDbLeaveTypeToUi(row.leaveType),
    startDate: row.startDate,
    endDate: row.endDate,
    days: row.totalDays,
    reason: row.reason,
    status: mapDbLeaveStatusToUi(row.status, row.payType),
    submittedAt:
      timestampToKarachiIsoDate(row.createdAt) ?? getKarachiTodayIso(),
    reviewedAt: timestampToKarachiIsoDate(row.reviewedAt),
    reviewerNote: row.adminRemarks ?? undefined,
  };
}

export function mapDbHalfDayToUi(row: HalfDayRequestRecord): HalfDayRequest {
  return {
    id: row.id,
    employeeId: row.employeeId,
    requestDate: row.requestDate,
    startTime: row.startTime,
    endTime: row.endTime,
    reason: row.reason,
    status: mapDbLeaveStatusToUi(row.status, row.payType),
    payType: row.payType ?? null,
    adminNote: row.adminNote ?? undefined,
    submittedAt:
      timestampToKarachiIsoDate(row.createdAt) ?? getKarachiTodayIso(),
    reviewedAt: timestampToKarachiIsoDate(row.reviewedAt),
  };
}

export function mapDbOffDayToUi(row: CompanyOffDayRecord): CompanyOffDay {
  return {
    id: row.id,
    offDate: row.offDate,
    type: row.type,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Payroll Mappers
// ---------------------------------------------------------------------------

export type DbPayrollStatus = 'draft' | 'finalized' | 'paid';

export function mapDbPayrollStatusToUi(
  status: DbPayrollStatus
): PayrollSlipStatus {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'finalized':
      return 'Approved';
    case 'paid':
      return 'Paid';
  }
}

export function mapUiPayrollStatusToDb(
  status: PayrollSlipStatus
): DbPayrollStatus | null {
  switch (status) {
    case 'Draft':
      return 'draft';
    case 'Approved':
      return 'finalized';
    case 'Paid':
      return 'paid';
    default:
      return null;
  }
}

export interface SerializedPayrollRecord {
  id: string;
  employeeId: string;
  payrollMonth: string;
  monthlyBaseSalary: number;
  dailyRate: number;
  presentDays: number;
  onTimeDays: number;
  lateDays: number;
  lateDeductionDays: number;
  lateDeductionAmount: number;
  approvedPaidLeaveDays: number;
  approvedUnpaidLeaveDays: number;
  unpaidLeaveDeductionAmount: number;
  absentDays: number;
  totalDeductionDays: number;
  totalDeductionAmount: number;
  finalPayableSalary: number;
  status: PayrollSlipStatus;
  finalizedAt?: string;
  updatedAt: string;
}

export function mapDbPayrollToSerialized(
  row: PayrollRecord
): SerializedPayrollRecord {
  return {
    id: row.id,
    employeeId: row.employeeId,
    payrollMonth: row.payrollMonth,
    monthlyBaseSalary: Number(row.monthlyBaseSalary) || 0,
    dailyRate: Number(row.dailyRate) || 0,
    presentDays: row.presentDays,
    onTimeDays: row.onTimeDays,
    lateDays: row.lateDays,
    lateDeductionDays: Number(row.lateDeductionDays) || 0,
    lateDeductionAmount: Number(row.lateDeductionAmount) || 0,
    approvedPaidLeaveDays: row.approvedPaidLeaveDays,
    approvedUnpaidLeaveDays: row.approvedUnpaidLeaveDays,
    unpaidLeaveDeductionAmount: Number(row.unpaidLeaveDeductionAmount) || 0,
    absentDays: row.absentDays,
    totalDeductionDays: Number(row.totalDeductionDays) || 0,
    totalDeductionAmount: Number(row.totalDeductionAmount) || 0,
    finalPayableSalary: Number(row.finalPayableSalary) || 0,
    status: mapDbPayrollStatusToUi(row.status),
    finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : undefined,
    updatedAt: row.updatedAt.toISOString(),
  };
}
