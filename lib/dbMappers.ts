import {
  type AttendanceLogRecord,
  type LeaveRequestRecord,
  type PayrollRecord,
  type UserRecord,
} from '@/db';
import {
  AttendanceRecord,
  AttendanceStatus,
  CurrentUser,
  Employee,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
} from '@/types';
import { PayrollSlipStatus } from '@/lib/payrollEngine';
import { computeHoursWorked } from '@/lib/timeUtils';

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
    if (dow !== 0 && dow !== 6) {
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
  return {
    role: 'employee',
    employeeId: row.id,
    email: row.email,
    name: row.name,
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
    department: row.department,
    designation: row.designation,
    monthlyBaseSalary: includeSalary ? Number(row.monthlyBaseSalary) || 0 : 0,
    schedule: {
      startTime: row.shiftStart,
      endTime: row.shiftEnd,
    },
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
  | 'absent'
  | 'paid_leave'
  | 'unpaid_leave';

export function mapDbAttendanceStatusToUi(
  status: DbAttendanceStatus
): AttendanceStatus {
  switch (status) {
    case 'on_time':
      return 'On Time';
    case 'late':
      return 'Late';
    case 'absent':
      return 'Absent';
    case 'paid_leave':
      return 'Paid Leave';
    case 'unpaid_leave':
      return 'Unpaid Leave';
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
    case 'Absent':
      return 'absent';
    case 'Paid Leave':
      return 'paid_leave';
    case 'Unpaid Leave':
      return 'unpaid_leave';
    case 'Half-Day':
      // Schema enum supports on_time/late/absent/paid_leave/unpaid_leave
      return 'late';
  }
}

export function mapDbAttendanceToUi(row: AttendanceLogRecord): AttendanceRecord {
  const checkInTime = timestampToKarachiHHMM(row.checkInAt);
  const checkOutTime = timestampToKarachiHHMM(row.checkOutAt);
  const hoursWorked = computeHoursWorked(checkInTime, checkOutTime);

  return {
    id: row.id,
    employeeId: row.employeeId,
    date: row.attendanceDate,
    scheduledStart: row.scheduledStart,
    scheduledEnd: row.scheduledEnd,
    checkInTime,
    checkOutTime,
    status: mapDbAttendanceStatusToUi(row.status),
    lateMinutes: row.lateMinutes ?? 0,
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
  | 'emergency_leave';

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
