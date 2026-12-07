import {
  AttendanceRecord,
  Employee,
  EmployeePayrollSummary,
  LateDeductionBreakdown,
  LateMilestone,
} from '@/types';

export const STANDARD_MONTH_DAYS = 30;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Daily salary rate derived from monthly base salary (monthlyBaseSalary / 30).
 */
export function calculateDailyRate(monthlyBaseSalary: number): number {
  if (!Number.isFinite(monthlyBaseSalary) || monthlyBaseSalary <= 0) return 0;
  return monthlyBaseSalary / STANDARD_MONTH_DAYS;
}

/**
 * Computes late arrival deduction days using milestone-based rules (no per-minute deductions):
 * - 0–2 late arrivals: 0 deduction days
 * - 3 late arrivals: 1.0 full day deduction
 * - 5 late arrivals (+2 additional): +0.5 day (1.5 days total)
 * - Above 5: +0.5 day for every 2 additional late arrivals (7 => 2.0, 9 => 2.5, etc.)
 */
export function calculateLateDeduction(
  lateCount: number
): LateDeductionBreakdown {
  const finiteCount = Number.isFinite(lateCount) ? lateCount : 0;
  const safeCount = Math.max(0, Math.floor(finiteCount));

  let deductionDays = 0;
  if (safeCount >= 3) {
    const additionalHalfSteps = Math.floor((safeCount - 3) / 2);
    deductionDays = 1.0 + additionalHalfSteps * 0.5;
  }

  // Build milestone progression list (always display 3 and 5, plus next/reached odd thresholds 7+)
  const highestMilestone = Math.max(5, safeCount >= 5 ? safeCount + (safeCount % 2 === 1 ? 2 : 1) : 5);
  const milestones: LateMilestone[] = [
    {
      threshold: 3,
      label: '3 late arrivals',
      daysAdded: 1.0,
      reached: safeCount >= 3,
    },
  ];

  for (let t = 5; t <= highestMilestone; t += 2) {
    milestones.push({
      threshold: t,
      label: `${t} late arrivals (+2)`,
      daysAdded: 0.5,
      reached: safeCount >= t,
    });
  }

  let nextThreshold: number | null = null;
  if (safeCount < 3) {
    nextThreshold = 3;
  } else {
    // Next odd threshold >= 5 strictly greater than safeCount
    nextThreshold = safeCount % 2 === 1 ? safeCount + 2 : safeCount + 1;
    if (nextThreshold < 5) nextThreshold = 5;
  }

  const latesUntilNextPenalty =
    nextThreshold !== null ? nextThreshold - safeCount : null;

  let explanation = '0–2 late arrivals carry no salary deduction.';
  if (safeCount === 3 || safeCount === 4) {
    explanation =
      '3rd late arrival triggered a 1.0 day deduction. Next +0.5 day penalty occurs at 5 late arrivals.';
  } else if (safeCount >= 5) {
    const extraBlocks = Math.floor((safeCount - 3) / 2);
    explanation = `3rd late arrival (1.0 day) + ${extraBlocks} additional 2-late milestone${extraBlocks === 1 ? '' : 's'} (+${(extraBlocks * 0.5).toFixed(1)} days) = ${deductionDays.toFixed(1)} days.`;
  }

  return {
    lateCount: safeCount,
    deductionDays,
    explanation,
    milestones,
    nextThreshold,
    latesUntilNextPenalty,
  };
}

/**
 * Calculates full payroll & deduction breakdown for one employee in a specific YYYY-MM month.
 */
export function calculateEmployeeMonthlyPayroll(
  employee: Employee,
  month: string,
  attendanceRecords: AttendanceRecord[]
): EmployeePayrollSummary {
  const monthRecords = attendanceRecords
    .filter((r) => r.employeeId === employee.id && r.date.startsWith(month))
    .sort((a, b) => a.date.localeCompare(b.date));

  let onTimeDays = 0;
  let absentDays = 0;
  const lateDates: {
    date: string;
    lateMinutes: number;
    checkInTime: string | null;
  }[] = [];
  const paidLeaveDates: string[] = [];
  const unpaidLeaveDates: string[] = [];

  monthRecords.forEach((rec) => {
    switch (rec.status) {
      case 'On Time':
        onTimeDays++;
        break;
      case 'Late':
        lateDates.push({
          date: rec.date,
          lateMinutes: rec.lateMinutes,
          checkInTime: rec.checkInTime,
        });
        break;
      case 'Paid Leave':
        paidLeaveDates.push(rec.date);
        break;
      case 'Unpaid Leave':
        unpaidLeaveDates.push(rec.date);
        break;
      case 'Absent':
        absentDays++;
        break;
    }
  });

  const lateDays = lateDates.length;
  const presentDays = onTimeDays + lateDays;
  const monthlyBaseSalary = employee.monthlyBaseSalary;
  const dailyRate = calculateDailyRate(monthlyBaseSalary);

  const lateBreakdown = calculateLateDeduction(lateDays);
  const lateDeductionDays = lateBreakdown.deductionDays;
  const lateDeductionAmount = roundCurrency(lateDeductionDays * dailyRate);

  const approvedPaidLeaveDays = paidLeaveDates.length;
  const approvedUnpaidLeaveDays = unpaidLeaveDates.length;
  const unpaidLeaveDeductionAmount = roundCurrency(
    approvedUnpaidLeaveDays * dailyRate
  );

  const totalDeductionDays = lateDeductionDays + approvedUnpaidLeaveDays;
  const totalDeductionAmount = roundCurrency(
    lateDeductionAmount + unpaidLeaveDeductionAmount
  );
  const finalPayableSalary = Math.max(
    0,
    roundCurrency(monthlyBaseSalary - totalDeductionAmount)
  );

  return {
    employee,
    month,
    monthlyBaseSalary,
    dailyRate,
    presentDays,
    onTimeDays,
    lateDays,
    lateDates,
    lateBreakdown,
    lateDeductionDays,
    lateDeductionAmount,
    approvedPaidLeaveDays,
    paidLeaveDates,
    approvedUnpaidLeaveDays,
    unpaidLeaveDates,
    unpaidLeaveDeductionAmount,
    absentDays,
    totalDeductionDays,
    totalDeductionAmount,
    finalPayableSalary,
  };
}

export interface MonthlyPayrollTotals {
  totalBasePayroll: number;
  totalLateDeductions: number;
  totalUnpaidLeaveDeductions: number;
  totalDeductions: number;
  totalNetPayable: number;
  employeesWithDeductions: number;
}

/**
 * Calculates payroll summaries for all Active employees (plus any Inactive employee with logs in that month).
 */
export function calculateMonthlyPayrollRoster(
  employees: Employee[],
  month: string,
  attendanceRecords: AttendanceRecord[]
): {
  summaries: EmployeePayrollSummary[];
  totals: MonthlyPayrollTotals;
} {
  const activeOrLogged = employees.filter((emp) => {
    if (emp.status === 'Active') return true;
    return attendanceRecords.some(
      (r) => r.employeeId === emp.id && r.date.startsWith(month)
    );
  });

  const summaries = activeOrLogged.map((emp) =>
    calculateEmployeeMonthlyPayroll(emp, month, attendanceRecords)
  );

  const totals = summaries.reduce<MonthlyPayrollTotals>(
    (acc, item) => {
      acc.totalBasePayroll = roundCurrency(
        acc.totalBasePayroll + item.monthlyBaseSalary
      );
      acc.totalLateDeductions = roundCurrency(
        acc.totalLateDeductions + item.lateDeductionAmount
      );
      acc.totalUnpaidLeaveDeductions = roundCurrency(
        acc.totalUnpaidLeaveDeductions + item.unpaidLeaveDeductionAmount
      );
      acc.totalDeductions = roundCurrency(
        acc.totalDeductions + item.totalDeductionAmount
      );
      acc.totalNetPayable = roundCurrency(
        acc.totalNetPayable + item.finalPayableSalary
      );
      if (item.totalDeductionAmount > 0) {
        acc.employeesWithDeductions += 1;
      }
      return acc;
    },
    {
      totalBasePayroll: 0,
      totalLateDeductions: 0,
      totalUnpaidLeaveDeductions: 0,
      totalDeductions: 0,
      totalNetPayable: 0,
      employeesWithDeductions: 0,
    }
  );

  return { summaries, totals };
}
