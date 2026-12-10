'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { AttendanceStatus } from '@/types';
import {
  formatDisplayDate,
  formatHoursDuration,
  formatLateDuration,
  formatLocalDate,
  formatLocalMonth,
  formatMonthLabel,
  formatOvertimeDuration,
  formatShiftRange,
  formatTime12,
} from '@/lib/timeUtils';
import { AttendanceStatusLabel } from '@/components/StatusLabel';
import ManualAttendanceModal from '@/components/admin/ManualAttendanceModal';

const STATUS_FILTERS: ('All' | AttendanceStatus | 'Half Day')[] = [
  'All',
  'On Time',
  'Late',
  'Late Covered',
  'Half Day',
  'Paid Leave',
  'Unpaid Leave',
  'Absent',
];

export default function AdminAttendanceLog() {
  const {
    employees,
    attendanceRecords,
    markManualAttendance,
    deleteAttendanceLog,
  } = useApp();

  const [selectedMonth, setSelectedMonth] = useState<string>(
    formatLocalMonth(new Date())
  );
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<
    'All' | AttendanceStatus | 'Half Day'
  >('All');
  const [modalTarget, setModalTarget] = useState<{
    employeeId?: string;
    date?: string;
    status?: AttendanceStatus;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    employeeName: string;
    date: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  const employeeMap = useMemo(() => {
    const map = new Map(employees.map((e) => [e.id, e]));
    return map;
  }, [employees]);

  const availableMonths = useMemo(() => {
    const months = Array.from(
      new Set(attendanceRecords.map((r) => r.date.slice(0, 7)))
    ).sort((a, b) => b.localeCompare(a));
    return months;
  }, [attendanceRecords]);

  const filteredRecords = useMemo(() => {
    return attendanceRecords
      .filter((rec) => {
        if (selectedDate) {
          if (rec.date !== selectedDate) return false;
        } else if (selectedMonth !== 'All') {
          if (!rec.date.startsWith(selectedMonth)) return false;
        }
        if (
          selectedEmployeeId !== 'All' &&
          rec.employeeId !== selectedEmployeeId
        ) {
          return false;
        }
        if (statusFilter === 'Half Day') {
          if (
            rec.status !== 'Paid Half Day' &&
            rec.status !== 'Unpaid Half Day' &&
            rec.status !== 'Half-Day'
          ) {
            return false;
          }
        } else if (statusFilter !== 'All' && rec.status !== statusFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        const empA = employeeMap.get(a.employeeId)?.employeeCode ?? '';
        const empB = employeeMap.get(b.employeeId)?.employeeCode ?? '';
        return empA.localeCompare(empB);
      });
  }, [
    attendanceRecords,
    selectedDate,
    selectedMonth,
    selectedEmployeeId,
    statusFilter,
    employeeMap,
  ]);

  const summary = useMemo(() => {
    let onTime = 0;
    let late = 0;
    let totalLateMinutes = 0;
    let absent = 0;
    let leave = 0;

    filteredRecords.forEach((rec) => {
      if (rec.status === 'On Time' || rec.status === 'Late Covered') onTime++;
      else if (rec.status === 'Late') {
        late++;
        totalLateMinutes +=
          rec.effectiveLateMinutes ??
          Math.max(0, (rec.lateMinutes || 0) - (rec.lateOffsetMinutes || 0));
      } else if (rec.status === 'Absent') {
        absent++;
      } else {
        leave++;
      }
    });

    return {
      total: filteredRecords.length,
      onTime,
      late,
      totalLateMinutes,
      absent,
      leave,
    };
  }, [filteredRecords]);

  const resetFilters = () => {
    setSelectedDate('');
    setSelectedMonth(formatLocalMonth(new Date()));
    setSelectedEmployeeId('All');
    setStatusFilter('All');
  };

  const handleQuickMark = async (
    employeeId: string,
    employeeName: string,
    date: string,
    status: 'On Time' | 'Absent'
  ) => {
    const res = await markManualAttendance({
      employeeId,
      date,
      status,
    });
    if (!res.ok) {
      showFeedback(res.error ?? 'Failed to update attendance record.');
      return;
    }
    showFeedback(
      `${employeeName} marked ${status === 'On Time' ? 'Present (On Time)' : 'Absent'} for ${formatDisplayDate(date)}.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            Attendance Monitoring
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Audit daily arrivals, manually mark Present or Absent for any date,
            and review late durations across the organization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() =>
              setModalTarget({
                employeeId:
                  selectedEmployeeId !== 'All' ? selectedEmployeeId : undefined,
                date: selectedDate || formatLocalDate(new Date()),
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#000000] bg-[#B8F00F] rounded-lg hover:bg-[#A7DB0D] transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </button>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className="px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="attendance-month-filter"
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
            >
              Month
            </label>
            <select
              id="attendance-month-filter"
              value={selectedDate ? 'All' : selectedMonth}
              disabled={Boolean(selectedDate)}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white disabled:bg-neutral-50 dark:disabled:bg-[#141414] disabled:text-neutral-400 dark:disabled:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            >
              <option value="All">All Seeded Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="attendance-date-filter"
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
            >
              Specific Date (optional)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="attendance-date-filter"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-200 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="px-2.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#141414]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="attendance-employee-filter"
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
            >
              Employee
            </label>
            <select
              id="attendance-employee-filter"
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            >
              <option value="All">All Employees</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.employeeCode})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Segmented Filter */}
        <div className="pt-2 border-t border-neutral-100 dark:border-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter attendance by status"
            className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg"
          >
            {STATUS_FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-[#0023BC] text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            <span>
              Logs:{' '}
              <strong className="text-[#000000] dark:text-white">
                {summary.total}
              </strong>
            </span>
            <span>
              On Time:{' '}
              <strong className="text-emerald-700 dark:text-[#B8F00F]">
                {summary.onTime}
              </strong>
            </span>
            <span>
              Late:{' '}
              <strong className="text-amber-700 dark:text-amber-400">
                {summary.late}
              </strong>
            </span>
            <span>
              Absent:{' '}
              <strong className="text-rose-700 dark:text-rose-400">
                {summary.absent}
              </strong>
            </span>
            <span>
              Leave:{' '}
              <strong className="text-[#000000] dark:text-white">
                {summary.leave}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        {filteredRecords.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#000000] dark:text-white">
              No attendance logs match these filters
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Try clearing the date filter, switching status, or marking manual
              attendance for this date.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Scheduled Shift</th>
                  <th className="py-3 px-4">Check-In</th>
                  <th className="py-3 px-4">Check-Out</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Delay / Hours</th>
                  <th className="py-3 px-6 text-right">Manual Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {filteredRecords.map((rec) => {
                  const emp = employeeMap.get(rec.employeeId);
                  const isOnTime = rec.status === 'On Time';
                  const isAbsent = rec.status === 'Absent';

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                    >
                      <td className="py-3 px-6 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                        {formatDisplayDate(rec.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#000000] dark:text-white">
                          {emp?.name ?? 'Unknown'}
                        </div>
                        <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                          {emp?.employeeCode ?? '—'} · {emp?.designation ?? '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-neutral-600 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                        {formatShiftRange(rec.scheduledStart, rec.scheduledEnd)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                        {formatTime12(rec.checkInTime)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                        {formatTime12(rec.checkOutTime)}
                        {rec.isNextDayCheckout ? ' (+1d)' : ''}
                      </td>
                      <td className="py-3 px-4">
                        <AttendanceStatusLabel status={rec.status} />
                        {(rec.status === 'Paid Leave' ||
                          rec.status === 'Unpaid Leave') &&
                          rec.leaveType && (
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                              {rec.leaveType}
                            </div>
                          )}
                        {rec.isUnapprovedHalfDay && (
                          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-1">
                            Unapproved
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                        {(() => {
                          const isHalfDay =
                            rec.status === 'Paid Half Day' ||
                            rec.status === 'Unpaid Half Day' ||
                            rec.status === 'Half-Day';
                          if (isHalfDay) {
                            return (
                              <div className="text-neutral-600 dark:text-neutral-300">
                                {formatHoursDuration(rec.hoursWorked)}
                              </div>
                            );
                          }
                          const effLate =
                            rec.effectiveLateMinutes ??
                            Math.max(
                              0,
                              (rec.lateMinutes || 0) -
                                (rec.lateOffsetMinutes || 0)
                            );
                          const covered = rec.lateOffsetMinutes ?? 0;
                          const ot = rec.overtimeMinutes ?? 0;
                          return (
                            <>
                              {effLate > 0 && (
                                <div className="text-amber-700 dark:text-amber-400 font-medium">
                                  {formatLateDuration(effLate)}
                                  {covered > 0 ? ` (${covered}m covered)` : ''}
                                </div>
                              )}
                              {rec.lateMinutes > 0 && effLate === 0 && (
                                <div className="text-emerald-700 dark:text-[#B8F00F] font-medium">
                                  {rec.lateMinutes}m late covered
                                </div>
                              )}
                              {ot > 0 && (
                                <div className="text-[#0023BC] dark:text-[#B8F00F] font-medium">
                                  {formatOvertimeDuration(ot)}
                                </div>
                              )}
                              <div className="text-neutral-600 dark:text-neutral-300">
                                {formatHoursDuration(rec.hoursWorked)}
                              </div>
                            </>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickMark(
                                rec.employeeId,
                                emp?.name ?? 'Employee',
                                rec.date,
                                'On Time'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors ${
                              isOnTime
                                ? 'bg-[#B8F00F] text-[#000000]'
                                : 'text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] hover:border-[#0023BC] hover:text-[#0023BC] dark:hover:border-[#B8F00F] dark:hover:text-[#B8F00F]'
                            }`}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Present</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickMark(
                                rec.employeeId,
                                emp?.name ?? 'Employee',
                                rec.date,
                                'Absent'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors ${
                              isAbsent
                                ? 'bg-rose-600 text-white'
                                : 'text-rose-700 dark:text-rose-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            }`}
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Absent</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setModalTarget({
                                employeeId: rec.employeeId,
                                date: rec.date,
                                status: rec.status,
                              })
                            }
                            title={`Edit attendance for ${emp?.name ?? 'employee'} on ${rec.date}`}
                            aria-label={`Edit attendance for ${emp?.name ?? 'employee'} on ${rec.date}`}
                            className="p-1.5 text-neutral-500 dark:text-neutral-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:text-[#0023BC] dark:hover:text-[#B8F00F] hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget({
                                id: rec.id,
                                employeeName: emp?.name ?? 'Employee',
                                date: rec.date,
                              });
                            }}
                            title={`Delete attendance for ${emp?.name ?? 'employee'} on ${rec.date}`}
                            aria-label={`Delete attendance for ${emp?.name ?? 'employee'} on ${rec.date}`}
                            className="p-1.5 text-rose-600 dark:text-rose-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalTarget && (
        <ManualAttendanceModal
          initialEmployeeId={modalTarget.employeeId}
          initialDate={modalTarget.date}
          initialStatus={modalTarget.status}
          onClose={() => setModalTarget(null)}
          onSaved={showFeedback}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-2xl shadow-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#000000] dark:text-white">
                Delete Attendance Record
              </h3>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                Remove attendance for{' '}
                <span className="font-medium text-[#000000] dark:text-white">
                  {deleteTarget.employeeName}
                </span>{' '}
                on{' '}
                <span className="font-mono text-[#000000] dark:text-white">
                  {formatDisplayDate(deleteTarget.date)}
                </span>
                ? This action cannot be undone.
              </p>
            </div>
            {deleteError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-700 dark:text-rose-400">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setDeleteError('');
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  setDeleteError('');
                  setIsDeleting(true);
                  try {
                    const res = await deleteAttendanceLog(deleteTarget.id);
                    if (!res.ok) {
                      setDeleteError(
                        res.error || 'Failed to delete attendance log.'
                      );
                      return;
                    }
                    const label = `${deleteTarget.employeeName} (${formatDisplayDate(deleteTarget.date)})`;
                    setDeleteTarget(null);
                    showFeedback(`Deleted attendance record for ${label}.`);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
