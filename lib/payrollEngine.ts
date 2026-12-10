import { AttendanceRecord, Employee, LeaveRequest, LeaveType } from '@/types';
import { timeToMinutes } from '@/lib/timeUtils';

// ---------------------------------------------------------------------------
// Configuration & Domain Types
// ---------------------------------------------------------------------------

export type CycleDaysMode = 'fixed_30' | 'fixed_26' | 'calendar_working_days';

export type PayrollSlipStatus = 'Draft' | 'Approved' | 'Paid';

export type LeaveQuotaCategory = 'annual' | 'sick' | 'casual';

export interface LatePenaltyPolicy {
  /** Number of lates per month allowed without penalty (default: 3 => lates 1–3 = 0d) */
  graceLates: number;
  /** Upper inclusive bound for Tier 1 escalating penalty (default: 5 => lates 4–5) */
  tier1MaxLates: number;
  /** Fraction of a day deducted per late in Tier 1 (default: 0.25 day/late) */
  tier1DeductionPerLate: number;
  /** Fraction of a day deducted per late beyond Tier 1 (default: 0.50 day/late) */
  tier2DeductionPerLate: number;
}

export interface PaidLeaveQuotaPolicy {
  annual: number;
  sick: number;
  casual: number;
}

export interface PayrollSettings {
  cycleDaysMode: CycleDaysMode;
  /** Default shift hours used when shift duration cannot be derived (default: 8) */
  defaultShiftHours: number;
  /** Optional YYYY-MM-DD holiday dates excluded in calendar_working_days mode */
  holidays: string[];
  /** Editable escalating late penalty policy */
  latePenaltyPolicy: LatePenaltyPolicy;
  /** Annual paid leave quota balances per employee */
  paidLeaveQuotas: PaidLeaveQuotaPolicy;
}

export interface PayrollAdjustmentItem {
  id: string;
  label: string;
  amount: number;
}

export interface EmployeeMonthlyAdjustments {
  allowances: PayrollAdjustmentItem[];
  manualDeductions: PayrollAdjustmentItem[];
}

export interface LatePenaltyBreakdown {
  lateCount: number;
  graceLatesLimit: number;
  tier1MaxLates: number;
  tier1RatePerLate: number;
  tier2RatePerLate: number;
  graceCount: number;
  tier1Count: number;
  tier1DeductionDays: number;
  tier2Count: number;
  tier2DeductionDays: number;
  totalDeductionDays: number;
  totalDeductionAmount: number;
  explanation: string;
}

export interface LeaveCategoryBalance {
  quota: number;
  usedPrior: number;
  usedInMonth: number;
  paidInMonth: number;
  overQuotaInMonth: number;
  remainingAfterMonth: number;
}

export interface PaidLeaveBalanceSummary {
  annual: LeaveCategoryBalance;
  sick: LeaveCategoryBalance;
  casual: LeaveCategoryBalance;
  totalQuota: number;
  totalRemaining: number;
}

export interface ComputedPayrollSlip {
  slipId: string;
  month: string; // YYYY-MM
  year: number;
  monthNumber: number; // 1-12
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  shiftStart: string;
  shiftEnd: string;
  status: PayrollSlipStatus;
  generatedAt: string;
  paidAt?: string;

  // Cycle & Rates
  cycleDaysMode: CycleDaysMode;
  totalCycleDays: number;
  calendarWorkingDays: number;
  shiftHours: number;
  baseSalary: number;
  dailyRate: number;
  hourlyRate: number;

  // Attendance Counts
  presentDays: number;
  onTimeDays: number;
  lateDays: number;
  halfDays: number;
  halfDaysCoveredByPaidLeave: number;
  halfDaysUnpaid: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  overQuotaLeaveDays: number;
  totalUnpaidLeaveAndAbsentDays: number;
  totalOvertimeMinutes: number;

  // Detailed Dates
  lateDates: { date: string; lateMinutes: number; checkInTime: string | null }[];
  paidLeaveDates: string[];
  unpaidLeaveDates: string[];
  absentDates: string[];
  overQuotaLeaveDates: string[];
  halfDayDates: { date: string; coveredByPaidLeave: boolean; notes?: string }[];

  // Breakdowns
  latePenalty: LatePenaltyBreakdown;
  leaveBalances: PaidLeaveBalanceSummary;
  lateDeductionDays: number;
  lateDeductionAmount: number;
  unpaidLeaveDeductionDays: number;
  unpaidLeaveDeductionAmount: number;
  halfDayDeductionDays: number;
  halfDayDeductionAmount: number;

  // Adjustments & Totals
  allowances: PayrollAdjustmentItem[];
  totalAllowances: number;
  manualDeductions: PayrollAdjustmentItem[];
  totalManualDeductions: number;
  grossEarnings: number;
  totalAttendanceDeductions: number;
  totalDeductions: number;
  rawNetSalary: number;
  netPayableSalary: number;
  wasClampedToZero: boolean;
}

export interface MonthlyPayrollRunSummary {
  month: string;
  year: number;
  monthNumber: number;
  totalCycleDays: number;
  generatedAt: string;
  slips: ComputedPayrollSlip[];
  totals: {
    totalBaseSalary: number;
    totalAllowances: number;
    totalGrossPayroll: number;
    totalLateDeductions: number;
    totalUnpaidLeaveDeductions: number;
    totalHalfDayDeductions: number;
    totalManualDeductions: number;
    totalDeductions: number;
    totalNetPayable: number;
    pendingPayslips: number;
    draftCount: number;
    approvedCount: number;
    paidCount: number;
  };
}

export interface PersistedPayrollState {
  settings: PayrollSettings;
  /** Keyed by YYYY-MM */
  runs: Record<string, MonthlyPayrollRunSummary>;
  /** Keyed by `${YYYY-MM}::${employeeId}` */
  adjustments: Record<string, EmployeeMonthlyAdjustments>;
  /** Keyed by slipId -> status */
  slipStatuses: Record<string, { status: PayrollSlipStatus; paidAt?: string }>;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettings = {
  cycleDaysMode: 'fixed_30',
  defaultShiftHours: 8,
  holidays: [],
  latePenaltyPolicy: {
    graceLates: 3,
    tier1MaxLates: 5,
    tier1DeductionPerLate: 0.25,
    tier2DeductionPerLate: 0.5,
  },
  paidLeaveQuotas: {
    annual: 12,
    sick: 8,
    casual: 6,
  },
};

export const EMPTY_ADJUSTMENTS: EmployeeMonthlyAdjustments = {
  allowances: [],
  manualDeductions: [],
};

// ---------------------------------------------------------------------------
// Pure Helpers
// ---------------------------------------------------------------------------

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundDays(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function buildPayrollMonthKey(year: number, monthNumber: number): string {
  const safeYear = Math.max(2000, Math.min(2100, Math.floor(year)));
  const safeMonth = Math.max(1, Math.min(12, Math.floor(monthNumber)));
  return `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
}

export function parsePayrollMonthKey(month: string): {
  year: number;
  monthNumber: number;
} {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthNumber = Number(mStr);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(monthNumber) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    const now = new Date();
    return { year: now.getFullYear(), monthNumber: now.getMonth() + 1 };
  }
  return { year, monthNumber };
}

export function buildPayslipId(month: string, employeeId: string): string {
  const safeMonth = month.replace(/[^0-9-]/g, '');
  const safeEmp = employeeId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `SLIP-${safeMonth}-${safeEmp}`;
}

export function parsePayslipId(
  slipId: string
): { month: string; employeeId: string } | null {
  const match = /^SLIP-(\d{4}-\d{2})-(.+)$/.exec(slipId.trim());
  if (!match) return null;
  return { month: match[1], employeeId: match[2] };
}

export function buildAdjustmentKey(month: string, employeeId: string): string {
  return `${month}::${employeeId}`;
}

/**
 * Counts Mon–Sat working days in the given month excluding configured holidays / company off-days.
 * Only Sunday (dow === 0) is a default weekly off-day.
 */
export function countCalendarWorkingDays(
  year: number,
  monthNumber: number,
  holidays: string[] = []
): number {
  const holidaySet = new Set(holidays.map((h) => h.trim()));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  let workingDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(Date.UTC(year, monthNumber - 1, d)).getUTCDay();
    if (dow === 0) continue;
    const iso = `${year}-${String(monthNumber).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (!holidaySet.has(iso)) {
      workingDays += 1;
    }
  }

  // Guard against division by zero if an entire month is marked holiday
  return Math.max(1, workingDays);
}

/**
 * Resolves the billing cycle divisor (30, 26, or calendar working days),
 * guaranteed >= 1 to eliminate any division-by-zero error.
 */
export function resolveTotalCycleDays(
  year: number,
  monthNumber: number,
  settings: PayrollSettings
): number {
  switch (settings.cycleDaysMode) {
    case 'fixed_26':
      return 26;
    case 'calendar_working_days':
      return countCalendarWorkingDays(year, monthNumber, settings.holidays);
    case 'fixed_30':
    default:
      return 30;
  }
}

/**
 * Computes shift hours from HH:mm schedule, falling back to defaultShiftHours (8h).
 * Always guaranteed >= 1 hour.
 */
export function resolveShiftHours(
  startTime: string | undefined,
  endTime: string | undefined,
  defaultShiftHours: number = 8
): number {
  const fallback =
    Number.isFinite(defaultShiftHours) && defaultShiftHours > 0
      ? defaultShiftHours
      : 8;
  if (!startTime || !endTime) return fallback;
  const startMins = timeToMinutes(startTime);
  const endMins = timeToMinutes(endTime);
  let diffMins = endMins - startMins;
  if (diffMins < 0) {
    diffMins += 24 * 60;
  }
  if (!Number.isFinite(diffMins) || diffMins <= 0) return fallback;
  return roundDays(Math.max(1, diffMins / 60));
}

/**
 * Normalizes a LeaveType into one of the three Paid Leave quota buckets.
 */
export function mapLeaveTypeToCategory(leaveType: LeaveType): LeaveQuotaCategory {
  switch (leaveType) {
    case 'Annual Leave':
      return 'annual';
    case 'Sick Leave':
      return 'sick';
    case 'Casual Leave':
    case 'Personal Leave':
    case 'Emergency Leave':
    default:
      return 'casual';
  }
}

/**
 * Sanitizes LatePenaltyPolicy inputs so invalid/inverted settings cannot produce NaN or negative penalties.
 */
export function sanitizeLatePenaltyPolicy(
  policy: LatePenaltyPolicy
): LatePenaltyPolicy {
  const graceLates = Math.max(
    0,
    Math.floor(Number.isFinite(policy.graceLates) ? policy.graceLates : 3)
  );
  const tier1MaxLates = Math.max(
    graceLates,
    Math.floor(Number.isFinite(policy.tier1MaxLates) ? policy.tier1MaxLates : 5)
  );
  const tier1DeductionPerLate = Math.max(
    0,
    Number.isFinite(policy.tier1DeductionPerLate)
      ? policy.tier1DeductionPerLate
      : 0.25
  );
  const tier2DeductionPerLate = Math.max(
    0,
    Number.isFinite(policy.tier2DeductionPerLate)
      ? policy.tier2DeductionPerLate
      : 0.5
  );

  return {
    graceLates,
    tier1MaxLates,
    tier1DeductionPerLate,
    tier2DeductionPerLate,
  };
}

/**
 * Escalating Late Penalty Rule (Deterministic & Pure):
 * - First `graceLates` (default 1–3): 0 deduction
 * - Lates `graceLates + 1` to `tier1MaxLates` (default 4–5): `tier1DeductionPerLate` (default 0.25 day/late)
 * - Beyond `tier1MaxLates` (default 6th+): `tier2DeductionPerLate` (default 0.50 day/late)
 */
export function calculateEscalatingLatePenalty(
  lateCount: number,
  dailyRate: number,
  rawPolicy: LatePenaltyPolicy = DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy
): LatePenaltyBreakdown {
  const policy = sanitizeLatePenaltyPolicy(rawPolicy);
  const safeLates = Math.max(
    0,
    Math.floor(Number.isFinite(lateCount) ? lateCount : 0)
  );
  const safeDailyRate =
    Number.isFinite(dailyRate) && dailyRate > 0 ? dailyRate : 0;

  const graceCount = Math.min(safeLates, policy.graceLates);
  const tier1Count = Math.max(
    0,
    Math.min(safeLates, policy.tier1MaxLates) - policy.graceLates
  );
  const tier2Count = Math.max(0, safeLates - policy.tier1MaxLates);

  const tier1DeductionDays = roundDays(
    tier1Count * policy.tier1DeductionPerLate
  );
  const tier2DeductionDays = roundDays(
    tier2Count * policy.tier2DeductionPerLate
  );
  const totalDeductionDays = roundDays(tier1DeductionDays + tier2DeductionDays);
  const totalDeductionAmount = roundMoney(totalDeductionDays * safeDailyRate);

  let explanation: string;
  if (safeLates === 0) {
    explanation = 'No late arrivals recorded this month (0.00 days deducted).';
  } else if (totalDeductionDays === 0) {
    explanation = `${safeLates} late${safeLates === 1 ? '' : 's'} within ${policy.graceLates}-late grace limit (0.00 days deducted).`;
  } else {
    const parts: string[] = [];
    if (graceCount > 0) parts.push(`${graceCount} grace (0d)`);
    if (tier1Count > 0) {
      parts.push(
        `${tier1Count} × ${policy.tier1DeductionPerLate.toFixed(2)}d = ${tier1DeductionDays.toFixed(2)}d`
      );
    }
    if (tier2Count > 0) {
      parts.push(
        `${tier2Count} × ${policy.tier2DeductionPerLate.toFixed(2)}d = ${tier2DeductionDays.toFixed(2)}d`
      );
    }
    explanation = `${parts.join(' + ')} = ${totalDeductionDays.toFixed(2)} days deducted.`;
  }

  return {
    lateCount: safeLates,
    graceLatesLimit: policy.graceLates,
    tier1MaxLates: policy.tier1MaxLates,
    tier1RatePerLate: policy.tier1DeductionPerLate,
    tier2RatePerLate: policy.tier2DeductionPerLate,
    graceCount,
    tier1Count,
    tier1DeductionDays,
    tier2Count,
    tier2DeductionDays,
    totalDeductionDays,
    totalDeductionAmount,
    explanation,
  };
}

function expandDateRangeWeekdays(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  if (end < start) return [];

  const weekdays: string[] = [];
  const allDays: string[] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const iso = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`;
    allDays.push(iso);
    const dow = cursor.getUTCDay();
    if (dow !== 0) {
      weekdays.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return weekdays.length > 0 ? weekdays : allDays;
}

/**
 * Evaluates annual Paid Leave balances (Annual, Sick, Casual) for an employee in a billing month
 * and determines which paid-leave dates in the target month fall within quota vs. exceed quota.
 */
export function evaluateEmployeePaidLeaveQuota(
  employeeId: string,
  month: string,
  leaveRequests: LeaveRequest[],
  paidLeaveAttendanceDates: string[],
  quotas: PaidLeaveQuotaPolicy = DEFAULT_PAYROLL_SETTINGS.paidLeaveQuotas,
  attendanceLeaveTypeByDate: Record<string, LeaveType> = {},
  workedOverrideDates: Set<string> = new Set()
): {
  balances: PaidLeaveBalanceSummary;
  withinQuotaDates: string[];
  overQuotaDates: string[];
} {
  const { year } = parsePayrollMonthKey(month);
  const yearPrefix = `${year}-`;

  const safeQuotas: PaidLeaveQuotaPolicy = {
    annual: Math.max(0, Math.floor(quotas.annual)),
    sick: Math.max(0, Math.floor(quotas.sick)),
    casual: Math.max(0, Math.floor(quotas.casual)),
  };

  // Map every approved paid leave date in the target calendar year to its category
  const dateCategoryMap = new Map<string, LeaveQuotaCategory>();
  const approvedPaidRequests = leaveRequests
    .filter(
      (req) =>
        req.employeeId === employeeId && req.status === 'Approved - Paid'
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  for (const req of approvedPaidRequests) {
    const category = mapLeaveTypeToCategory(req.leaveType);
    const expanded = expandDateRangeWeekdays(req.startDate, req.endDate);
    for (const d of expanded) {
      if (
        d.startsWith(yearPrefix) &&
        !dateCategoryMap.has(d) &&
        !workedOverrideDates.has(d)
      ) {
        dateCategoryMap.set(d, category);
      }
    }
  }

  // Ensure any attendance-logged Paid Leave dates in the current month use their stored leaveType (fallback: casual)
  for (const d of paidLeaveAttendanceDates) {
    if (d.startsWith(month) && !dateCategoryMap.has(d)) {
      const attLeaveType = attendanceLeaveTypeByDate[d];
      dateCategoryMap.set(
        d,
        attLeaveType ? mapLeaveTypeToCategory(attLeaveType) : 'casual'
      );
    }
  }

  const usedPrior: Record<LeaveQuotaCategory, number> = {
    annual: 0,
    sick: 0,
    casual: 0,
  };
  const usedInMonth: Record<LeaveQuotaCategory, number> = {
    annual: 0,
    sick: 0,
    casual: 0,
  };
  const paidInMonth: Record<LeaveQuotaCategory, number> = {
    annual: 0,
    sick: 0,
    casual: 0,
  };
  const overQuotaInMonth: Record<LeaveQuotaCategory, number> = {
    annual: 0,
    sick: 0,
    casual: 0,
  };

  const withinQuotaDates: string[] = [];
  const overQuotaDates: string[] = [];

  const sortedDates = Array.from(dateCategoryMap.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  let monthlyAutoCasualAllowanceUsed = false;

  for (const d of sortedDates) {
    const dateMonth = d.slice(0, 7);
    const category = dateCategoryMap.get(d)!;

    if (dateMonth < month) {
      usedPrior[category] += 1;
    } else if (dateMonth === month) {
      const consumedSoFar = usedPrior[category] + usedInMonth[category];
      usedInMonth[category] += 1;

      const isMonthlyCasualAllowance =
        attendanceLeaveTypeByDate[d] === 'Casual Leave' &&
        !monthlyAutoCasualAllowanceUsed;

      if (isMonthlyCasualAllowance) {
        monthlyAutoCasualAllowanceUsed = true;
        paidInMonth[category] += 1;
        withinQuotaDates.push(d);
      } else if (consumedSoFar < safeQuotas[category]) {
        paidInMonth[category] += 1;
        withinQuotaDates.push(d);
      } else {
        overQuotaInMonth[category] += 1;
        overQuotaDates.push(d);
      }
    }
  }

  const buildCategorySummary = (
    cat: LeaveQuotaCategory
  ): LeaveCategoryBalance => {
    const quota = safeQuotas[cat];
    const remainingAfterMonth = Math.max(
      0,
      quota - (usedPrior[cat] + usedInMonth[cat])
    );
    return {
      quota,
      usedPrior: usedPrior[cat],
      usedInMonth: usedInMonth[cat],
      paidInMonth: paidInMonth[cat],
      overQuotaInMonth: overQuotaInMonth[cat],
      remainingAfterMonth,
    };
  };

  const annual = buildCategorySummary('annual');
  const sick = buildCategorySummary('sick');
  const casual = buildCategorySummary('casual');

  return {
    balances: {
      annual,
      sick,
      casual,
      totalQuota: annual.quota + sick.quota + casual.quota,
      totalRemaining:
        annual.remainingAfterMonth +
        sick.remainingAfterMonth +
        casual.remainingAfterMonth,
    },
    withinQuotaDates,
    overQuotaDates,
  };
}

// ---------------------------------------------------------------------------
// Core Payroll Computation (Single Employee & Full Monthly Roster)
// ---------------------------------------------------------------------------

export interface ComputeEmployeePayrollParams {
  employee: Employee;
  month: string; // YYYY-MM
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  settings?: PayrollSettings;
  adjustments?: EmployeeMonthlyAdjustments;
  status?: PayrollSlipStatus;
  paidAt?: string;
  generatedAt?: string;
}

/**
 * Pure, deterministic monthly payroll calculator for a single employee.
 */
export function computeEmployeePayrollSlip(
  params: ComputeEmployeePayrollParams
): ComputedPayrollSlip {
  const {
    employee,
    month,
    attendanceRecords,
    leaveRequests,
    settings = DEFAULT_PAYROLL_SETTINGS,
    adjustments = EMPTY_ADJUSTMENTS,
    status = 'Draft',
    paidAt,
    generatedAt = new Date().toISOString(),
  } = params;

  const { year, monthNumber } = parsePayrollMonthKey(month);
  const calendarWorkingDays = countCalendarWorkingDays(
    year,
    monthNumber,
    settings.holidays
  );
  const totalCycleDays = resolveTotalCycleDays(year, monthNumber, settings);
  const shiftHours = resolveShiftHours(
    employee.schedule?.startTime,
    employee.schedule?.endTime,
    settings.defaultShiftHours
  );

  const baseSalary = Math.max(
    0,
    Number.isFinite(employee.monthlyBaseSalary) ? employee.monthlyBaseSalary : 0
  );
  // Division-by-zero safe: totalCycleDays >= 1 and shiftHours >= 1
  const dailyRate = roundMoney(baseSalary / totalCycleDays);
  const exactDailyRate = baseSalary / totalCycleDays;
  const hourlyRate = roundMoney(exactDailyRate / shiftHours);

  // Filter employee attendance logs for the selected YYYY-MM billing cycle
  const monthRecords = attendanceRecords
    .filter((r) => r.employeeId === employee.id && r.date.startsWith(month))
    .sort((a, b) => a.date.localeCompare(b.date));

  let onTimeDays = 0;
  let totalOvertimeMinutes = 0;
  const lateDates: {
    date: string;
    lateMinutes: number;
    checkInTime: string | null;
  }[] = [];
  const rawPaidLeaveDates: string[] = [];
  const attendanceLeaveTypeByDate: Record<string, LeaveType> = {};
  const workedOverrideDates = new Set<string>();
  const unpaidLeaveDates: string[] = [];
  const absentDates: string[] = [];
  const halfDayDates: {
    date: string;
    coveredByPaidLeave: boolean;
    isUnapproved?: boolean;
    notes?: string;
  }[] = [];
  let unapprovedHalfDays = 0;

  for (const rec of monthRecords) {
    const isHalfDayRecord =
      rec.status === 'Paid Half Day' ||
      rec.status === 'Unpaid Half Day' ||
      rec.status === 'Half-Day';

    if (!isHalfDayRecord) {
      totalOvertimeMinutes += Math.max(0, rec.overtimeMinutes ?? 0);
    }

    if (
      rec.status === 'On Time' ||
      rec.status === 'Late' ||
      rec.status === 'Late Covered' ||
      isHalfDayRecord
    ) {
      workedOverrideDates.add(rec.date);
    }

    switch (rec.status) {
      case 'On Time':
      case 'Late Covered':
        onTimeDays += 1;
        break;
      case 'Late': {
        const effectiveLateMins =
          rec.effectiveLateMinutes ??
          Math.max(0, (rec.lateMinutes || 0) - (rec.lateOffsetMinutes || 0));
        if ((rec.lateMinutes || 0) > 0 && effectiveLateMins === 0) {
          onTimeDays += 1;
        } else {
          lateDates.push({
            date: rec.date,
            lateMinutes: effectiveLateMins,
            checkInTime: rec.checkInTime,
          });
        }
        break;
      }
      case 'Paid Half Day':
      case 'Unpaid Half Day':
      case 'Half-Day': {
        const isUnapproved = rec.isUnapprovedHalfDay === true;
        if (isUnapproved) {
          unapprovedHalfDays += 1;
        }
        halfDayDates.push({
          date: rec.date,
          coveredByPaidLeave: true,
          isUnapproved,
          notes: rec.notes,
        });
        break;
      }
      case 'Paid Leave':
        rawPaidLeaveDates.push(rec.date);
        if (rec.leaveType) {
          attendanceLeaveTypeByDate[rec.date] = rec.leaveType;
        }
        break;
      case 'Unpaid Leave':
        unpaidLeaveDates.push(rec.date);
        break;
      case 'Absent':
        absentDates.push(rec.date);
        break;
    }
  }

  // Evaluate Paid Leave balance quota vs excess days
  const quotaEval = evaluateEmployeePaidLeaveQuota(
    employee.id,
    month,
    leaveRequests,
    rawPaidLeaveDates,
    settings.paidLeaveQuotas,
    attendanceLeaveTypeByDate,
    workedOverrideDates
  );

  const paidLeaveDates = quotaEval.withinQuotaDates;
  const overQuotaLeaveDates = quotaEval.overQuotaDates;

  const lateDays = lateDates.length;
  const halfDays = halfDayDates.length;
  const isUnapprovedDeductionActive = unapprovedHalfDays >= 2;
  if (isUnapprovedDeductionActive) {
    for (const h of halfDayDates) {
      if (h.isUnapproved) {
        h.coveredByPaidLeave = false;
      }
    }
  }
  const halfDaysCoveredByPaidLeave = halfDayDates.filter(
    (h) => h.coveredByPaidLeave
  ).length;
  const halfDaysUnpaid = isUnapprovedDeductionActive ? unapprovedHalfDays : 0;
  const presentDays = onTimeDays + lateDays + halfDays;
  const paidLeaveDays = paidLeaveDates.length;
  const unpaidLeaveDays = unpaidLeaveDates.length;
  const absentDays = absentDates.length;
  const overQuotaLeaveDays = overQuotaLeaveDates.length;

  // Escalating Late Penalty (using exact daily rate for precision, then rounded to cents)
  const latePenalty = calculateEscalatingLatePenalty(
    lateDays,
    exactDailyRate,
    settings.latePenaltyPolicy
  );

  // Unpaid Leave + Unapproved Absences + Over-Quota Leaves (1.0 × Daily Rate per day)
  const totalUnpaidLeaveAndAbsentDays =
    unpaidLeaveDays + absentDays + overQuotaLeaveDays;
  const unpaidLeaveDeductionDays = roundDays(totalUnpaidLeaveAndAbsentDays);
  const unpaidLeaveDeductionAmount = roundMoney(
    unpaidLeaveDeductionDays * exactDailyRate
  );

  // Half-Day Deduction (0.5 × Daily Rate per uncovered half-day)
  const halfDayDeductionDays = roundDays(halfDaysUnpaid * 0.5);
  const halfDayDeductionAmount = roundMoney(
    halfDayDeductionDays * exactDailyRate
  );

  // Sanitize Allowances & Manual Deductions
  const allowances: PayrollAdjustmentItem[] = (adjustments.allowances ?? [])
    .filter((item) => item.label.trim().length > 0 && Number.isFinite(item.amount))
    .map((item) => ({
      id: item.id,
      label: item.label.trim(),
      amount: roundMoney(Math.max(0, item.amount)),
    }));

  const manualDeductions: PayrollAdjustmentItem[] = (
    adjustments.manualDeductions ?? []
  )
    .filter((item) => item.label.trim().length > 0 && Number.isFinite(item.amount))
    .map((item) => ({
      id: item.id,
      label: item.label.trim(),
      amount: roundMoney(Math.max(0, item.amount)),
    }));

  const totalAllowances = roundMoney(
    allowances.reduce((sum, item) => sum + item.amount, 0)
  );
  const totalManualDeductions = roundMoney(
    manualDeductions.reduce((sum, item) => sum + item.amount, 0)
  );

  const grossEarnings = roundMoney(baseSalary + totalAllowances);
  const totalAttendanceDeductions = roundMoney(
    latePenalty.totalDeductionAmount +
      unpaidLeaveDeductionAmount +
      halfDayDeductionAmount
  );
  const totalDeductions = roundMoney(
    totalAttendanceDeductions + totalManualDeductions
  );

  // Guard against negative Net Salary
  const rawNetSalary = roundMoney(grossEarnings - totalDeductions);
  const netPayableSalary = Math.max(0, rawNetSalary);
  const wasClampedToZero = rawNetSalary < 0;

  return {
    slipId: buildPayslipId(month, employee.id),
    month,
    year,
    monthNumber,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    department: employee.department,
    designation: employee.designation,
    shiftStart: employee.schedule?.startTime ?? '09:00',
    shiftEnd: employee.schedule?.endTime ?? '17:00',
    status,
    generatedAt,
    paidAt,

    cycleDaysMode: settings.cycleDaysMode,
    totalCycleDays,
    calendarWorkingDays,
    shiftHours,
    baseSalary,
    dailyRate,
    hourlyRate,

    presentDays,
    onTimeDays,
    lateDays,
    halfDays,
    halfDaysCoveredByPaidLeave,
    halfDaysUnpaid,
    absentDays,
    paidLeaveDays,
    unpaidLeaveDays,
    overQuotaLeaveDays,
    totalUnpaidLeaveAndAbsentDays,
    totalOvertimeMinutes,

    lateDates,
    paidLeaveDates,
    unpaidLeaveDates,
    absentDates,
    overQuotaLeaveDates,
    halfDayDates,

    latePenalty,
    leaveBalances: quotaEval.balances,
    lateDeductionDays: latePenalty.totalDeductionDays,
    lateDeductionAmount: latePenalty.totalDeductionAmount,
    unpaidLeaveDeductionDays,
    unpaidLeaveDeductionAmount,
    halfDayDeductionDays,
    halfDayDeductionAmount,

    allowances,
    totalAllowances,
    manualDeductions,
    totalManualDeductions,
    grossEarnings,
    totalAttendanceDeductions,
    totalDeductions,
    rawNetSalary,
    netPayableSalary,
    wasClampedToZero,
  };
}

/**
 * Runs deterministic monthly payroll across all active employees (plus inactive employees who have logs in that month).
 */
export function computeMonthlyPayrollRun(params: {
  employees: Employee[];
  month: string;
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  settings?: PayrollSettings;
  adjustmentsByKey?: Record<string, EmployeeMonthlyAdjustments>;
  slipStatuses?: Record<string, { status: PayrollSlipStatus; paidAt?: string }>;
  generatedAt?: string;
}): MonthlyPayrollRunSummary {
  const {
    employees,
    month,
    attendanceRecords,
    leaveRequests,
    settings = DEFAULT_PAYROLL_SETTINGS,
    adjustmentsByKey = {},
    slipStatuses = {},
    generatedAt = new Date().toISOString(),
  } = params;

  const { year, monthNumber } = parsePayrollMonthKey(month);
  const totalCycleDays = resolveTotalCycleDays(year, monthNumber, settings);

  const eligibleEmployees = employees.filter((emp) => {
    if (emp.status === 'Active') return true;
    return attendanceRecords.some(
      (r) => r.employeeId === emp.id && r.date.startsWith(month)
    );
  });

  const slips = eligibleEmployees.map((employee) => {
    const slipId = buildPayslipId(month, employee.id);
    const adjKey = buildAdjustmentKey(month, employee.id);
    const savedStatus = slipStatuses[slipId];

    return computeEmployeePayrollSlip({
      employee,
      month,
      attendanceRecords,
      leaveRequests,
      settings,
      adjustments: adjustmentsByKey[adjKey] ?? EMPTY_ADJUSTMENTS,
      status: savedStatus?.status ?? 'Draft',
      paidAt: savedStatus?.paidAt,
      generatedAt,
    });
  });

  const totals = slips.reduce(
    (acc, slip) => {
      acc.totalBaseSalary = roundMoney(acc.totalBaseSalary + slip.baseSalary);
      acc.totalAllowances = roundMoney(
        acc.totalAllowances + slip.totalAllowances
      );
      acc.totalGrossPayroll = roundMoney(
        acc.totalGrossPayroll + slip.grossEarnings
      );
      acc.totalLateDeductions = roundMoney(
        acc.totalLateDeductions + slip.lateDeductionAmount
      );
      acc.totalUnpaidLeaveDeductions = roundMoney(
        acc.totalUnpaidLeaveDeductions + slip.unpaidLeaveDeductionAmount
      );
      acc.totalHalfDayDeductions = roundMoney(
        acc.totalHalfDayDeductions + slip.halfDayDeductionAmount
      );
      acc.totalManualDeductions = roundMoney(
        acc.totalManualDeductions + slip.totalManualDeductions
      );
      acc.totalDeductions = roundMoney(
        acc.totalDeductions + slip.totalDeductions
      );
      acc.totalNetPayable = roundMoney(
        acc.totalNetPayable + slip.netPayableSalary
      );

      if (slip.status === 'Draft') acc.draftCount += 1;
      else if (slip.status === 'Approved') acc.approvedCount += 1;
      else if (slip.status === 'Paid') acc.paidCount += 1;

      if (slip.status !== 'Paid') {
        acc.pendingPayslips += 1;
      }

      return acc;
    },
    {
      totalBaseSalary: 0,
      totalAllowances: 0,
      totalGrossPayroll: 0,
      totalLateDeductions: 0,
      totalUnpaidLeaveDeductions: 0,
      totalHalfDayDeductions: 0,
      totalManualDeductions: 0,
      totalDeductions: 0,
      totalNetPayable: 0,
      pendingPayslips: 0,
      draftCount: 0,
      approvedCount: 0,
      paidCount: 0,
    }
  );

  return {
    month,
    year,
    monthNumber,
    totalCycleDays,
    generatedAt,
    slips,
    totals,
  };
}
