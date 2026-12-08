'use client';

import React, { useMemo, useState } from 'react';
import {
  FileText,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  ComputedPayrollSlip,
  PayrollSlipStatus,
} from '@/lib/payrollEngine';
import {
  formatCurrencyExact,
  formatLocalMonth,
  formatMonthLabel,
} from '@/lib/timeUtils';
import PayslipModal from '@/components/PayslipModal';
import PayrollSettingsModal from '@/components/admin/PayrollSettingsModal';
import PayrollAdjustmentsModal from '@/components/admin/PayrollAdjustmentsModal';

function getSlipStatusButtonClasses(status: PayrollSlipStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-[#B8F00F] text-[#000000] border border-[#9FD10C] hover:brightness-95';
    case 'Approved':
      return 'bg-[#0023BC] text-white border border-[#0023BC] hover:bg-[#001C99]';
    case 'Draft':
    default:
      return 'bg-neutral-100 text-neutral-700 dark:bg-[#1A1A1A] dark:text-neutral-300 border border-neutral-200 dark:border-[#2E2E2E] hover:bg-neutral-200 dark:hover:bg-[#262626]';
  }
}

export default function PayrollManagement() {
  const {
    currentUser,
    attendanceRecords,
    payrollSettings,
    payrollRuns,
    getMonthlyPayroll,
    runMonthlyPayroll,
    updatePayrollSettings,
    updateEmployeeAdjustments,
    cyclePayslipStatus,
  } = useApp();

  const [selectedMonth, setSelectedMonth] = useState<string>(
    formatLocalMonth(new Date())
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PayrollSlipStatus>(
    'ALL'
  );
  const [selectedSlipId, setSelectedSlipId] = useState<string | null>(null);
  const [adjustingSlipId, setAdjustingSlipId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);
  const [isRunningPayroll, setIsRunningPayroll] = useState(false);

  const isAdmin = currentUser?.role === 'admin';

  const availableMonths = useMemo(() => {
    const set = new Set<string>([formatLocalMonth(new Date())]);
    attendanceRecords.forEach((r) => set.add(r.date.slice(0, 7)));
    Object.keys(payrollRuns).forEach((m) => set.add(m));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [attendanceRecords, payrollRuns]);

  const payrollRun = useMemo(
    () => (isAdmin ? getMonthlyPayroll(selectedMonth) : null),
    [isAdmin, getMonthlyPayroll, selectedMonth]
  );

  const slips = useMemo(() => payrollRun?.slips ?? [], [payrollRun]);
  const totals = payrollRun?.totals ?? {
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
  };

  const filteredSlips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slips.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.employeeName.toLowerCase().includes(q) ||
        s.employeeCode.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q)
      );
    });
  }, [slips, searchQuery, statusFilter]);

  const selectedSlip: ComputedPayrollSlip | null = useMemo(() => {
    if (!selectedSlipId) return null;
    return slips.find((s) => s.slipId === selectedSlipId) ?? null;
  }, [slips, selectedSlipId]);

  const adjustingSlip: ComputedPayrollSlip | null = useMemo(() => {
    if (!adjustingSlipId) return null;
    return slips.find((s) => s.slipId === adjustingSlipId) ?? null;
  }, [slips, adjustingSlipId]);

  // Strict RBAC guard: Payroll management is exclusively accessible to Admins
  if (!isAdmin) {
    return null;
  }

  const handleRunPayroll = async () => {
    if (isRunningPayroll) return;
    setIsRunningPayroll(true);
    try {
      const saved = await runMonthlyPayroll(selectedMonth);
      setRecalcNotice(
        saved
          ? `Payroll recalculated and saved to PostgreSQL for ${formatMonthLabel(selectedMonth)}.`
          : `Failed to save payroll for ${formatMonthLabel(selectedMonth)}.`
      );
      window.setTimeout(() => setRecalcNotice(null), 3500);
    } finally {
      setIsRunningPayroll(false);
    }
  };

  const { graceLates, tier1MaxLates, tier1DeductionPerLate, tier2DeductionPerLate } =
    payrollSettings.latePenaltyPolicy;

  return (
    <div className="space-y-6">
      <div className={selectedSlip ? 'print:hidden space-y-6' : 'space-y-6'}>
        {/* Header, Month Selector & Engine Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
              Payroll Management
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Automated monthly payroll engine synced with attendance, escalating
              late penalties, paid leave quotas, and adjustments.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div className="w-full sm:w-48">
              <label
                htmlFor="payroll-month-selector"
                className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
              >
                Payroll Month
              </label>
              <select
                id="payroll-month-selector"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#000000] dark:text-white bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors h-[38px]"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#0023BC] dark:text-[#B8F00F]" />
              <span>Engine Settings</span>
            </button>

            <button
              type="button"
              disabled={isRunningPayroll}
              onClick={() => void handleRunPayroll()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors h-[38px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRunningPayroll ? 'animate-spin' : ''}`}
              />
              <span>{isRunningPayroll ? 'Saving...' : 'Run Payroll'}</span>
            </button>
          </div>
        </div>

        {recalcNotice && (
          <div className="px-4 py-2.5 rounded-lg bg-[#B8F00F] text-[#000000] text-xs font-semibold">
            {recalcNotice}
          </div>
        )}

        {/* 4-Column Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Total Gross Payroll
            </p>
            <p className="text-2xl font-bold text-[#000000] dark:text-white tabular-nums mt-2">
              {formatCurrencyExact(totals.totalGrossPayroll)}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
              Base {formatCurrencyExact(totals.totalBaseSalary)} + Allowances{' '}
              {formatCurrencyExact(totals.totalAllowances)}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Total Deductions
            </p>
            <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-2">
              -{formatCurrencyExact(totals.totalDeductions)}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
              Late: {formatCurrencyExact(totals.totalLateDeductions)} · Unpaid:{' '}
              {formatCurrencyExact(totals.totalUnpaidLeaveDeductions)} · Half:{' '}
              {formatCurrencyExact(totals.totalHalfDayDeductions)}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Net Payable Payroll
            </p>
            <p className="text-2xl font-bold text-[#0023BC] dark:text-[#B8F00F] tabular-nums mt-2">
              {formatCurrencyExact(totals.totalNetPayable)}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
              {slips.length} employees · {payrollRun?.totalCycleDays ?? 30}-day
              cycle basis
            </p>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Payslip Disbursement
            </p>
            <p className="text-2xl font-bold text-[#000000] dark:text-white tabular-nums mt-2">
              {totals.paidCount}
              <span className="text-base font-normal text-neutral-400 dark:text-neutral-500">
                /{slips.length} Paid
              </span>
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
              {totals.approvedCount} Approved · {totals.draftCount} Draft
            </p>
          </div>
        </div>

        {/* Search, Status Filter & Live Rule Reference Strip */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative w-full md:max-w-xs">
              <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter employee, code, or designation..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-200 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'Draft', 'Approved', 'Paid'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    statusFilter === status
                      ? 'bg-[#0023BC] text-white'
                      : 'bg-neutral-100 dark:bg-[#141414] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-[#1F1F1F]'
                  }`}
                >
                  {status === 'ALL' ? 'All Slips' : status}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-2 border-t border-neutral-100 dark:border-[#1B1B1B]">
            Active Engine Basis: Daily Rate = Base /{' '}
            {payrollRun?.totalCycleDays ?? 30} · Late Policy: 1–{graceLates} =
            0d grace, {graceLates + 1}–{tier1MaxLates} ={' '}
            {tier1DeductionPerLate.toFixed(2)}d/late, &gt;{tier1MaxLates} ={' '}
            {tier2DeductionPerLate.toFixed(2)}d/late · Paid Leave within quota
            (Annual {payrollSettings.paidLeaveQuotas.annual} / Sick{' '}
            {payrollSettings.paidLeaveQuotas.sick} / Casual{' '}
            {payrollSettings.paidLeaveQuotas.casual}) = 0 deduction.
          </p>
        </div>

        {/* Comprehensive Payroll Table */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
          {filteredSlips.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-[#000000] dark:text-white">
                No matching payroll records found
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Adjust your employee search or payslip status filter to view
                records.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
                className="mt-4 px-3.5 py-2 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-3 text-right">Base &amp; Daily</th>
                    <th className="py-3 px-3 text-right">Attendance</th>
                    <th className="py-3 px-3 text-right">Leaves</th>
                    <th className="py-3 px-3 text-right">Allowances</th>
                    <th className="py-3 px-3 text-right">Deductions</th>
                    <th className="py-3 px-3 text-right">Net Payable</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                  {filteredSlips.map((slip) => (
                    <tr
                      key={slip.slipId}
                      onClick={() => setSelectedSlipId(slip.slipId)}
                      className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-[#000000] dark:text-white">
                          {slip.employeeName}
                        </div>
                        <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                          {slip.employeeCode} · {slip.designation}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-[#000000] dark:text-white font-medium">
                          {formatCurrencyExact(slip.baseSalary)}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">
                          {formatCurrencyExact(slip.dailyRate)}/day
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-[#000000] dark:text-white">
                          {slip.presentDays} present
                          {slip.halfDays > 0 && (
                            <span className="text-purple-700 dark:text-purple-400">
                              {' '}
                              ({slip.halfDays}h)
                            </span>
                          )}
                        </div>
                        <div
                          className={
                            slip.lateDays > graceLates
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }
                        >
                          {slip.lateDays} late
                          {slip.absentDays > 0 && (
                            <span className="text-rose-700 dark:text-rose-400">
                              {' '}
                              · {slip.absentDays} absent
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-emerald-700 dark:text-[#B8F00F]">
                          {slip.paidLeaveDays} paid
                        </div>
                        <div
                          className={
                            slip.totalUnpaidLeaveAndAbsentDays > 0
                              ? 'text-rose-700 dark:text-rose-400 font-medium'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }
                        >
                          {slip.totalUnpaidLeaveAndAbsentDays} unpaid
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {slip.totalAllowances > 0 ? (
                          <span className="text-emerald-700 dark:text-[#B8F00F] font-medium">
                            +{formatCurrencyExact(slip.totalAllowances)}
                          </span>
                        ) : (
                          <span className="text-neutral-400 dark:text-neutral-500">
                            0.00
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {slip.totalDeductions > 0 ? (
                          <>
                            <div className="text-rose-700 dark:text-rose-400 font-medium">
                              -{formatCurrencyExact(slip.totalDeductions)}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {slip.lateDeductionDays > 0
                                ? `Late ${slip.lateDeductionDays.toFixed(2)}d`
                                : '0d late'}
                              {slip.totalManualDeductions > 0
                                ? ` · Man ${formatCurrencyExact(slip.totalManualDeductions)}`
                                : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-neutral-400 dark:text-neutral-500">
                            0.00
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-sm font-bold text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                        <div>{formatCurrencyExact(slip.netPayableSalary)}</div>
                        {slip.wasClampedToZero && (
                          <div className="text-[10px] font-normal text-amber-600 dark:text-amber-400">
                            Clamped ≥ 0
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void cyclePayslipStatus(slip.slipId);
                          }}
                          title="Click to cycle Draft → Approved → Paid"
                          className={`px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide rounded-md transition-all ${getSlipStatusButtonClasses(slip.status)}`}
                        >
                          {slip.status}
                        </button>
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAdjustingSlipId(slip.slipId);
                            }}
                            title="Edit Allowances & Manual Deductions"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Adjust</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSlipId(slip.slipId);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Payslip</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedSlip && (
        <PayslipModal
          slip={selectedSlip}
          onClose={() => setSelectedSlipId(null)}
        />
      )}

      {adjustingSlip && (
        <PayrollAdjustmentsModal
          slip={adjustingSlip}
          onSave={(nextAdjustments) =>
            updateEmployeeAdjustments(
              adjustingSlip.month,
              adjustingSlip.employeeId,
              nextAdjustments
            )
          }
          onClose={() => setAdjustingSlipId(null)}
        />
      )}

      {settingsOpen && (
        <PayrollSettingsModal
          settings={payrollSettings}
          onSave={(nextSettings) => {
            updatePayrollSettings(nextSettings);
            setRecalcNotice(
              'Payroll engine settings updated and monthly runs recalculated.'
            );
            window.setTimeout(() => setRecalcNotice(null), 3500);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
