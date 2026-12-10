'use client';

import React from 'react';
import { useApp } from '@/context/AppContext';
import { ComputedPayrollSlip, PayrollSlipStatus } from '@/lib/payrollEngine';
import {
  formatCurrencyExact,
  formatDisplayDate,
  formatLateDuration,
  formatMonthLabel,
  formatShiftRange,
  formatTime12,
} from '@/lib/timeUtils';

function getStatusClasses(status: PayrollSlipStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-[#B8F00F] text-[#000000] print:border print:border-neutral-900';
    case 'Approved':
      return 'bg-[#0023BC] text-white print:border print:border-neutral-700 print:text-[#000000] print:bg-neutral-100';
    case 'Draft':
    default:
      return 'bg-neutral-100 text-neutral-700 dark:bg-[#1E1E1E] dark:text-neutral-300 print:border print:border-neutral-400 print:text-[#000000]';
  }
}

export default function PayslipDocument({
  slip,
}: {
  slip: ComputedPayrollSlip;
}) {
  const { currentUser } = useApp();

  // Strict RBAC guard: Payslips are strictly Admin-only
  if (currentUser?.role !== 'admin') {
    return null;
  }

  const { latePenalty, leaveBalances } = slip;

  return (
    <div className="payslip-sheet bg-white dark:bg-[#0A0A0A] print:bg-white text-[#000000] dark:text-white print:text-[#000000] space-y-6">
      {/* Company Header, Pay Period & Payment Status */}
      <div className="pb-5 border-b border-neutral-200 dark:border-[#222222] print:border-neutral-300 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[#B8F00F] ring-2 ring-[#0023BC] print:hidden"
              aria-hidden="true"
            />
            <p className="text-xl font-bold tracking-tight text-[#000000] dark:text-white print:text-[#000000]">
              Identity
            </p>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 print:text-neutral-600 mt-0.5">
            Official Monthly Salary Statement &amp; Attendance Payslip
          </p>
          <p className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 print:text-neutral-600 mt-1 tabular-nums">
            Slip ID: {slip.slipId}
          </p>
        </div>

        <div className="sm:text-right flex flex-col sm:items-end gap-1.5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Pay Period
          </p>
          <p className="text-base font-bold text-[#0023BC] dark:text-[#B8F00F] print:text-[#000000]">
            {formatMonthLabel(slip.month)}
          </p>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded ${getStatusClasses(slip.status)}`}
          >
            Status: {slip.status}
          </span>
        </div>
      </div>

      {/* Employee Details & Compensation Basis Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-neutral-200 dark:border-[#222222] print:border-neutral-300 text-xs">
        <div>
          <p className="text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Employee
          </p>
          <p className="font-bold text-[#000000] dark:text-white print:text-[#000000] text-sm mt-0.5">
            {slip.employeeName}
          </p>
          <p className="font-mono text-neutral-500 dark:text-neutral-400 print:text-neutral-600 tabular-nums">
            ID: {slip.employeeCode}
          </p>
        </div>

        <div>
          <p className="text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Designation
          </p>
          <p className="font-medium text-[#000000] dark:text-white print:text-[#000000] mt-0.5">
            {slip.designation}
          </p>
        </div>

        <div>
          <p className="text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Shift &amp; Cycle Basis
          </p>
          <p className="font-mono font-medium text-[#000000] dark:text-white print:text-[#000000] tabular-nums mt-0.5">
            {formatShiftRange(slip.shiftStart, slip.shiftEnd)}
          </p>
          <p className="text-neutral-500 dark:text-neutral-400 print:text-neutral-600 tabular-nums">
            {slip.totalCycleDays} cycle days · {slip.shiftHours}h/day
          </p>
        </div>

        <div>
          <p className="text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Daily &amp; Hourly Rate
          </p>
          <p className="font-mono font-bold text-[#000000] dark:text-white print:text-[#000000] text-sm tabular-nums mt-0.5">
            {formatCurrencyExact(slip.dailyRate)} / day
          </p>
          <p className="font-mono text-neutral-500 dark:text-neutral-400 print:text-neutral-600 tabular-nums">
            {formatCurrencyExact(slip.hourlyRate)} / hr
          </p>
        </div>
      </div>

      {/* Attendance Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-lg border border-neutral-200 dark:border-[#222222] print:border-neutral-300 px-3.5 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-50">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Working Days
          </p>
          <p className="font-mono text-base font-bold text-[#000000] dark:text-white print:text-[#000000] tabular-nums mt-0.5">
            {slip.calendarWorkingDays}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-[#222222] print:border-neutral-300 px-3.5 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-50">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Present
          </p>
          <p className="font-mono text-base font-bold text-emerald-700 dark:text-[#B8F00F] print:text-[#000000] tabular-nums mt-0.5">
            {slip.presentDays}
            {slip.halfDays > 0 && (
              <span className="text-[11px] font-normal text-neutral-500 ml-1">
                ({slip.halfDays} half)
              </span>
            )}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-[#222222] print:border-neutral-300 px-3.5 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-50">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Paid Leaves
          </p>
          <p className="font-mono text-base font-bold text-[#0023BC] dark:text-[#6B8CFF] print:text-[#000000] tabular-nums mt-0.5">
            {slip.paidLeaveDays}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-[#222222] print:border-neutral-300 px-3.5 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-50">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Unpaid Leaves
          </p>
          <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums mt-0.5">
            {slip.totalUnpaidLeaveAndAbsentDays}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 dark:border-[#222222] print:border-neutral-300 px-3.5 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-50">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
            Late Count
          </p>
          <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-400 print:text-[#000000] tabular-nums mt-0.5">
            {slip.lateDays}
          </p>
        </div>
      </div>

      {/* Side-by-Side Earnings & Deductions Table */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Earnings Column */}
        <div className="border border-neutral-200 dark:border-[#222222] print:border-neutral-300 rounded-lg overflow-hidden flex flex-col justify-between">
          <div>
            <div className="px-4 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-100 border-b border-neutral-200 dark:border-[#222222] print:border-neutral-300 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#000000] dark:text-white print:text-[#000000]">
                Earnings
              </span>
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                Amount
              </span>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] print:divide-neutral-200 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#000000] dark:text-white print:text-[#000000]">
                    Base Salary
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                    Fixed monthly salary ({slip.totalCycleDays}-day cycle)
                  </p>
                </div>
                <span className="font-mono font-semibold text-[#000000] dark:text-white print:text-[#000000] tabular-nums">
                  {formatCurrencyExact(slip.baseSalary)}
                </span>
              </div>

              {slip.allowances.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium text-[#000000] dark:text-white print:text-[#000000]">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                      Monthly allowance
                    </p>
                  </div>
                  <span className="font-mono font-medium text-emerald-700 dark:text-[#B8F00F] print:text-[#000000] tabular-nums">
                    +{formatCurrencyExact(item.amount)}
                  </span>
                </div>
              ))}

              {slip.allowances.length === 0 && (
                <div className="px-4 py-2.5 text-[11px] text-neutral-400 dark:text-neutral-500 print:text-neutral-600">
                  No additional allowances applied this cycle.
                </div>
              )}
            </div>
          </div>

          <div className="px-4 py-3 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-100 border-t border-neutral-200 dark:border-[#222222] print:border-neutral-300 flex items-center justify-between text-xs">
            <span className="font-bold text-[#000000] dark:text-white print:text-[#000000]">
              Total Gross Earnings
            </span>
            <span className="font-mono text-sm font-bold text-[#000000] dark:text-white print:text-[#000000] tabular-nums">
              {formatCurrencyExact(slip.grossEarnings)}
            </span>
          </div>
        </div>

        {/* Deductions Column */}
        <div className="border border-neutral-200 dark:border-[#222222] print:border-neutral-300 rounded-lg overflow-hidden flex flex-col justify-between">
          <div>
            <div className="px-4 py-2.5 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-100 border-b border-neutral-200 dark:border-[#222222] print:border-neutral-300 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#000000] dark:text-white print:text-[#000000]">
                Deductions
              </span>
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                Amount
              </span>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] print:divide-neutral-200 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-[#000000] dark:text-white print:text-[#000000]">
                    Late Arrival Penalties
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                    {slip.lateDays} lates · {slip.lateDeductionDays.toFixed(2)}{' '}
                    deduction days
                  </p>
                </div>
                <span className="font-mono font-medium text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums">
                  -{formatCurrencyExact(slip.lateDeductionAmount)}
                </span>
              </div>

              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-[#000000] dark:text-white print:text-[#000000]">
                    Unpaid Leaves &amp; Absences
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                    {slip.unpaidLeaveDeductionDays.toFixed(2)} days ×{' '}
                    {formatCurrencyExact(slip.dailyRate)}/day
                  </p>
                </div>
                <span className="font-mono font-medium text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums">
                  -{formatCurrencyExact(slip.unpaidLeaveDeductionAmount)}
                </span>
              </div>

              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-[#000000] dark:text-white print:text-[#000000]">
                    Half-Day Deductions
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                    {slip.halfDaysUnpaid > 0
                      ? `Unapproved Half Days (${slip.halfDaysUnpaid} × 0.50d = ${slip.halfDayDeductionDays.toFixed(2)} day)`
                      : `${slip.halfDaysUnpaid} uncovered × 0.50 day`}
                    {slip.halfDaysCoveredByPaidLeave > 0
                      ? ` (${slip.halfDaysCoveredByPaidLeave} covered / 0 deduction)`
                      : ''}
                  </p>
                </div>
                <span className="font-mono font-medium text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums">
                  -{formatCurrencyExact(slip.halfDayDeductionAmount)}
                </span>
              </div>

              {slip.manualDeductions.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium text-[#000000] dark:text-white print:text-[#000000]">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 print:text-neutral-600">
                      Manual deduction
                    </p>
                  </div>
                  <span className="font-mono font-medium text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums">
                    -{formatCurrencyExact(item.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="px-4 py-3 bg-neutral-50 dark:bg-[#141414] print:bg-neutral-100 border-t border-neutral-200 dark:border-[#222222] print:border-neutral-300 flex items-center justify-between text-xs">
            <span className="font-bold text-[#000000] dark:text-white print:text-[#000000]">
              Total Deductions
            </span>
            <span className="font-mono text-sm font-bold text-rose-700 dark:text-rose-400 print:text-[#000000] tabular-nums">
              -{formatCurrencyExact(slip.totalDeductions)}
            </span>
          </div>
        </div>
      </div>

      {/* Highlighted Net Salary Payable Box */}
      <div className="rounded-xl p-5 bg-[#0023BC] text-white dark:bg-[#B8F00F] dark:text-[#000000] print:bg-neutral-100 print:text-[#000000] print:border-2 print:border-[#000000] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider opacity-85">
            Net Salary Payable
          </p>
          <p className="text-xs opacity-80 mt-0.5">
            Gross {formatCurrencyExact(slip.grossEarnings)} − Deductions{' '}
            {formatCurrencyExact(slip.totalDeductions)}
            {slip.wasClampedToZero ? ' (clamped at 0.00 minimum)' : ''}
          </p>
        </div>
        <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums">
          {formatCurrencyExact(slip.netPayableSalary)}
        </p>
      </div>

      {/* Audit Trail: Late Escalation Math & Leave Quota Balances */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-neutral-200 dark:border-[#222222] print:border-neutral-300 text-xs">
        {/* Late Penalty Escalation Audit */}
        <div className="space-y-2">
          <h4 className="font-bold text-[#000000] dark:text-white print:text-[#000000]">
            Late Penalty Calculation ({latePenalty.lateCount} lates)
          </h4>
          <p className="text-neutral-600 dark:text-neutral-400 print:text-neutral-700 leading-relaxed">
            {latePenalty.explanation}
          </p>
          <div className="space-y-1 pt-1 font-mono tabular-nums">
            <div className="flex items-center justify-between py-1 border-b border-neutral-100 dark:border-[#1E1E1E] print:border-neutral-200">
              <span className="text-neutral-600 dark:text-neutral-400 print:text-neutral-700">
                Grace Tier (1–{latePenalty.graceLatesLimit})
              </span>
              <span>{latePenalty.graceCount} lates · 0.00d</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-neutral-100 dark:border-[#1E1E1E] print:border-neutral-200">
              <span className="text-neutral-600 dark:text-neutral-400 print:text-neutral-700">
                Tier 1 ({latePenalty.graceLatesLimit + 1}–
                {latePenalty.tier1MaxLates} @ {latePenalty.tier1RatePerLate.toFixed(2)}d)
              </span>
              <span>
                {latePenalty.tier1Count} lates · -{latePenalty.tier1DeductionDays.toFixed(2)}d
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-neutral-600 dark:text-neutral-400 print:text-neutral-700">
                Tier 2 (&gt;{latePenalty.tier1MaxLates} @{' '}
                {latePenalty.tier2RatePerLate.toFixed(2)}d)
              </span>
              <span>
                {latePenalty.tier2Count} lates · -{latePenalty.tier2DeductionDays.toFixed(2)}d
              </span>
            </div>
          </div>

          {slip.lateDates.length > 0 && (
            <div className="pt-2">
              <p className="font-medium text-neutral-500 dark:text-neutral-400 print:text-neutral-600 mb-1">
                Late Arrival Dates
              </p>
              <ul className="space-y-1 font-mono tabular-nums">
                {slip.lateDates.map((item) => (
                  <li
                    key={item.date}
                    className="flex items-center justify-between text-neutral-700 dark:text-neutral-300 print:text-neutral-800"
                  >
                    <span>
                      {formatDisplayDate(item.date)} (
                      {formatTime12(item.checkInTime)})
                    </span>
                    <span className="text-amber-700 dark:text-amber-400 print:text-neutral-800">
                      {formatLateDuration(item.lateMinutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Paid Leave Balance & Unpaid/Half-Day Dates */}
        <div className="space-y-3">
          <div>
            <h4 className="font-bold text-[#000000] dark:text-white print:text-[#000000]">
              Annual Paid Leave Quotas (Remaining Balance)
            </h4>
            <div className="grid grid-cols-3 gap-2 mt-1.5 font-mono tabular-nums">
              <div className="p-2 rounded border border-neutral-200 dark:border-[#222222] print:border-neutral-300">
                <p className="text-[10px] uppercase text-neutral-500">Annual</p>
                <p className="font-bold mt-0.5">
                  {leaveBalances.annual.remainingAfterMonth}/{leaveBalances.annual.quota}
                </p>
              </div>
              <div className="p-2 rounded border border-neutral-200 dark:border-[#222222] print:border-neutral-300">
                <p className="text-[10px] uppercase text-neutral-500">Sick</p>
                <p className="font-bold mt-0.5">
                  {leaveBalances.sick.remainingAfterMonth}/{leaveBalances.sick.quota}
                </p>
              </div>
              <div className="p-2 rounded border border-neutral-200 dark:border-[#222222] print:border-neutral-300">
                <p className="text-[10px] uppercase text-neutral-500">Casual</p>
                <p className="font-bold mt-0.5">
                  {leaveBalances.casual.remainingAfterMonth}/{leaveBalances.casual.quota}
                </p>
              </div>
            </div>
          </div>

          {(slip.unpaidLeaveDates.length > 0 ||
            slip.absentDates.length > 0 ||
            slip.overQuotaLeaveDates.length > 0) && (
            <div>
              <p className="font-bold text-[#000000] dark:text-white print:text-[#000000] mb-1">
                Unpaid Leave &amp; Absence Dates ({slip.totalUnpaidLeaveAndAbsentDays})
              </p>
              <ul className="space-y-1 font-mono tabular-nums">
                {slip.unpaidLeaveDates.map((d) => (
                  <li key={`u-${d}`} className="flex justify-between">
                    <span>{formatDisplayDate(d)} · Unpaid Leave</span>
                    <span className="text-rose-700 dark:text-rose-400 print:text-[#000000]">
                      -{formatCurrencyExact(slip.dailyRate)}
                    </span>
                  </li>
                ))}
                {slip.absentDates.map((d) => (
                  <li key={`a-${d}`} className="flex justify-between">
                    <span>{formatDisplayDate(d)} · Absent</span>
                    <span className="text-rose-700 dark:text-rose-400 print:text-[#000000]">
                      -{formatCurrencyExact(slip.dailyRate)}
                    </span>
                  </li>
                ))}
                {slip.overQuotaLeaveDates.map((d) => (
                  <li key={`o-${d}`} className="flex justify-between">
                    <span>{formatDisplayDate(d)} · Over Paid Quota</span>
                    <span className="text-rose-700 dark:text-rose-400 print:text-[#000000]">
                      -{formatCurrencyExact(slip.dailyRate)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {slip.halfDayDates.length > 0 && (
            <div>
              <p className="font-bold text-[#000000] dark:text-white print:text-[#000000] mb-1">
                Half-Day Dates ({slip.halfDayDates.length})
              </p>
              <ul className="space-y-1 font-mono tabular-nums">
                {slip.halfDayDates.map((h) => (
                  <li key={`h-${h.date}`} className="flex justify-between">
                    <span>
                      {formatDisplayDate(h.date)} ·{' '}
                      {h.coveredByPaidLeave
                        ? 'Half Day (No Deduction)'
                        : 'Unapproved Half Day'}
                    </span>
                    <span
                      className={
                        h.coveredByPaidLeave
                          ? 'text-emerald-700 dark:text-[#B8F00F] print:text-[#000000]'
                          : 'text-rose-700 dark:text-rose-400 print:text-[#000000]'
                      }
                    >
                      {h.coveredByPaidLeave
                        ? '0.00'
                        : `-${formatCurrencyExact(slip.dailyRate * 0.5)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
