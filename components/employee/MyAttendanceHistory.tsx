'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { AttendanceStatus } from '@/types';
import {
  formatDisplayDate,
  formatHoursDuration,
  formatLateDuration,
  formatLocalMonth,
  formatMonthLabel,
  formatOvertimeDuration,
  formatShiftRange,
  formatTime12,
} from '@/lib/timeUtils';
import { AttendanceStatusLabel } from '@/components/StatusLabel';

const STATUS_OPTIONS: ('All' | AttendanceStatus | 'Half Day')[] = [
  'All',
  'On Time',
  'Late',
  'Late Covered',
  'Half Day',
  'Paid Leave',
  'Unpaid Leave',
  'Absent',
];

export default function MyAttendanceHistory() {
  const { activeEmployee, attendanceRecords } = useApp();

  const [selectedMonth, setSelectedMonth] = useState<string>(
    formatLocalMonth(new Date())
  );
  const [statusFilter, setStatusFilter] = useState<
    'All' | AttendanceStatus | 'Half Day'
  >('All');

  const personalRecords = useMemo(() => {
    if (!activeEmployee) return [];
    return attendanceRecords
      .filter((r) => r.employeeId === activeEmployee.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceRecords, activeEmployee]);

  const availableMonths = useMemo(() => {
    const months = Array.from(
      new Set(personalRecords.map((r) => r.date.slice(0, 7)))
    ).sort((a, b) => b.localeCompare(a));
    return months;
  }, [personalRecords]);

  const filteredRecords = useMemo(() => {
    return personalRecords.filter((rec) => {
      if (selectedMonth !== 'All' && !rec.date.startsWith(selectedMonth)) {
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
    });
  }, [personalRecords, selectedMonth, statusFilter]);

  const summary = useMemo(() => {
    let onTime = 0;
    let late = 0;
    let totalLateMins = 0;
    let totalHours = 0;
    let leaveOrAbsent = 0;

    filteredRecords.forEach((r) => {
      if (r.status === 'On Time' || r.status === 'Late Covered') onTime++;
      else if (r.status === 'Late') {
        late++;
        totalLateMins +=
          r.effectiveLateMinutes ??
          Math.max(0, (r.lateMinutes || 0) - (r.lateOffsetMinutes || 0));
      } else {
        leaveOrAbsent++;
      }
      totalHours += r.hoursWorked || 0;
    });

    return { onTime, late, totalLateMins, totalHours, leaveOrAbsent };
  }, [filteredRecords]);

  if (!activeEmployee) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            My Attendance History
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Personal check-in timestamps, late delay tracking, and leave logs
            for {activeEmployee.name}.
          </p>
        </div>

        <div className="w-full sm:w-56">
          <label
            htmlFor="my-attendance-month"
            className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
          >
            Reporting Month
          </label>
          <select
            id="my-attendance-month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
          >
            <option value="All">All Seeded Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filter & Summary Bar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Filter personal attendance by status"
          className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg self-start"
        >
          {STATUS_OPTIONS.map((status) => (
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
            On Time:{' '}
            <strong className="text-emerald-700 dark:text-[#B8F00F]">
              {summary.onTime}
            </strong>
          </span>
          <span>
            Late:{' '}
            <strong className="text-amber-700 dark:text-amber-400">
              {summary.late}
            </strong>{' '}
            ({summary.totalLateMins}m)
          </span>
          <span>
            Leave/Absent:{' '}
            <strong className="text-[#000000] dark:text-white">
              {summary.leaveOrAbsent}
            </strong>
          </span>
          <span>
            Hours:{' '}
            <strong className="text-[#000000] dark:text-white">
              {summary.totalHours.toFixed(1)}h
            </strong>
          </span>
        </div>
      </div>

      {/* Personal Attendance Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        {filteredRecords.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#000000] dark:text-white">
              No attendance entries for this filter
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Select another month or status filter to inspect your records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Scheduled Shift</th>
                  <th className="py-3 px-4">Check-In</th>
                  <th className="py-3 px-4">Check-Out</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Late Delay</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-6 text-right">Hours Worked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {filteredRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                  >
                    <td className="py-3 px-6 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      {formatDisplayDate(rec.date)}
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
                            <span className="text-neutral-400 dark:text-neutral-600">
                              —
                            </span>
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
                        if (effLate === 0 && covered === 0 && ot === 0) {
                          return (
                            <span className="text-neutral-400 dark:text-neutral-600">
                              —
                            </span>
                          );
                        }
                        return (
                          <div className="flex flex-col gap-0.5">
                            {effLate > 0 && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                {formatLateDuration(effLate)}
                                {covered > 0 ? ` (${covered}m covered)` : ''}
                              </span>
                            )}
                            {rec.lateMinutes > 0 && effLate === 0 && (
                              <span className="text-emerald-700 dark:text-[#B8F00F] font-medium">
                                {rec.lateMinutes}m late covered
                              </span>
                            )}
                            {ot > 0 && (
                              <span className="text-[#0023BC] dark:text-[#B8F00F] font-medium">
                                {formatOvertimeDuration(ot)}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-500 dark:text-neutral-400 max-w-xs truncate">
                      {rec.notes ?? '—'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs text-[#000000] dark:text-neutral-200 tabular-nums whitespace-nowrap">
                      {formatHoursDuration(rec.hoursWorked)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
