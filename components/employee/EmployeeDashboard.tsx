'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { EmployeeSection } from '@/types';
import {
  formatDisplayDate,
  formatHoursDuration,
  formatLateDuration,
  formatMonthLabel,
  formatOvertimeDuration,
  formatShiftRange,
  formatTime12,
} from '@/lib/timeUtils';
import { AttendanceStatusLabel } from '@/components/StatusLabel';
import QrAttendanceCard from '@/components/employee/QrAttendanceCard';

const KARACHI_TZ = 'Asia/Karachi';

function getKarachiDateStr(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function getPreviousIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export default function EmployeeDashboard({
  onNavigate,
}: {
  onNavigate: (section: EmployeeSection) => void;
}) {
  const { activeEmployee, attendanceRecords, leaveRequests, halfDayRequests } =
    useApp();

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const todayStr = getKarachiDateStr(now);
  const yesterdayStr = getPreviousIsoDate(todayStr);
  const currentMonthStr = todayStr.slice(0, 7);

  const employeeRecords = useMemo(() => {
    if (!activeEmployee) return [];
    return attendanceRecords
      .filter((r) => r.employeeId === activeEmployee.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceRecords, activeEmployee]);

  const todayRecord = useMemo(
    () => employeeRecords.find((r) => r.date === todayStr),
    [employeeRecords, todayStr]
  );

  // Cross-midnight support: if no log exists for today yet, resume yesterday's open shift
  const activeShiftRecord = useMemo(() => {
    if (todayRecord) return todayRecord;
    const yesterdayLog = employeeRecords.find((r) => r.date === yesterdayStr);
    if (
      yesterdayLog &&
      yesterdayLog.checkInTime &&
      !yesterdayLog.checkOutTime
    ) {
      return yesterdayLog;
    }
    return undefined;
  }, [todayRecord, employeeRecords, yesterdayStr]);

  const monthStats = useMemo(() => {
    const thisMonth = employeeRecords.filter((r) =>
      r.date.startsWith(currentMonthStr)
    );
    const onTimeCount = thisMonth.filter((r) => r.status === 'On Time').length;
    const coveredCount = thisMonth.filter(
      (r) => r.status === 'Late Covered'
    ).length;
    const lateCount = thisMonth.filter((r) => r.status === 'Late').length;
    const totalLateMins = thisMonth.reduce((sum, r) => {
      const effectiveLate =
        r.effectiveLateMinutes ??
        Math.max(0, (r.lateMinutes || 0) - (r.lateOffsetMinutes || 0));
      return sum + effectiveLate;
    }, 0);
    const leaveDays = thisMonth.filter(
      (r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave'
    ).length;

    return {
      presentDays: onTimeCount + coveredCount + lateCount,
      onTimeCount: onTimeCount + coveredCount,
      coveredCount,
      lateCount,
      totalLateMins,
      leaveDays,
    };
  }, [employeeRecords, currentMonthStr]);

  const pendingLeaves = useMemo(() => {
    if (!activeEmployee) return 0;
    return leaveRequests.filter(
      (l) => l.employeeId === activeEmployee.id && l.status === 'Pending'
    ).length;
  }, [leaveRequests, activeEmployee]);

  const approvedHalfDayToday = useMemo(() => {
    if (!activeEmployee) return undefined;
    return halfDayRequests.find(
      (r) =>
        r.employeeId === activeEmployee.id &&
        r.requestDate === todayStr &&
        (r.status === 'Approved - Paid' || r.status === 'Approved - Unpaid')
    );
  }, [halfDayRequests, activeEmployee, todayStr]);

  if (!activeEmployee) return null;

  const isHalfDayToday = Boolean(
    approvedHalfDayToday ||
      activeShiftRecord?.status === 'Paid Half Day' ||
      activeShiftRecord?.status === 'Unpaid Half Day' ||
      activeShiftRecord?.status === 'Half-Day'
  );

  const isOnLeaveToday =
    !isHalfDayToday &&
    (activeShiftRecord?.status === 'Paid Leave' ||
      activeShiftRecord?.status === 'Unpaid Leave') &&
    !activeShiftRecord?.checkInTime;
  const isSundayToday =
    new Date(`${todayStr}T12:00:00Z`).getUTCDay() === 0;
  const hasCheckedIn = Boolean(activeShiftRecord?.checkInTime);
  const hasCheckedOut = Boolean(activeShiftRecord?.checkOutTime);

  const liveClockStr = now.toLocaleTimeString('en-US', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="space-y-8">
      {/* Greeting & Shift Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {activeEmployee.employeeCode} · {activeEmployee.designation}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white mt-1">
            Welcome back, {activeEmployee.name.split(' ')[0]}
          </h1>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Assigned Work Shift
          </p>
          <p className="font-mono text-sm font-bold text-[#0023BC] dark:text-[#B8F00F] tabular-nums mt-0.5">
            {formatShiftRange(
              activeEmployee.schedule.startTime,
              activeEmployee.schedule.endTime
            )}
            {activeEmployee.graceMinutes > 0
              ? ` · ${activeEmployee.graceMinutes}m grace`
              : ''}
          </p>
        </div>
      </div>

      {/* Primary Check-In / Check-Out Focal Panel */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Live Asia/Karachi Date/Time & Today Status */}
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {formatDisplayDate(todayStr)} · Asia/Karachi (PKT)
              </p>
              <div className="font-mono text-4xl sm:text-5xl font-bold tracking-tight text-[#000000] dark:text-white tabular-nums mt-1">
                {liveClockStr}
              </div>
            </div>

            {/* Today's Attendance Readout */}
            <div className="pt-5 border-t border-neutral-100 dark:border-[#1E1E1E] grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Today&apos;s Status
                </p>
                <div className="mt-1.5">
                  {activeShiftRecord ? (
                    <AttendanceStatusLabel status={activeShiftRecord.status} />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Not Checked In</span>
                    </span>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Check-In
                </p>
                <p className="font-mono text-sm font-semibold text-[#000000] dark:text-white tabular-nums mt-1">
                  {activeShiftRecord
                    ? formatTime12(activeShiftRecord.checkInTime)
                    : '—'}
                </p>
              </div>

              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Check-Out
                </p>
                <p className="font-mono text-sm font-semibold text-[#000000] dark:text-white tabular-nums mt-1">
                  {activeShiftRecord
                    ? `${formatTime12(activeShiftRecord.checkOutTime)}${activeShiftRecord.isNextDayCheckout ? ' (+1d)' : ''}`
                    : '—'}
                </p>
              </div>

              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Arrival Variance
                </p>
                <p className="font-mono text-sm font-medium tabular-nums mt-1">
                  {(activeShiftRecord?.effectiveLateMinutes ??
                    activeShiftRecord?.lateMinutes ??
                    0) > 0 ? (
                    <span className="text-amber-700 dark:text-amber-400">
                      {formatLateDuration(
                        activeShiftRecord?.effectiveLateMinutes ??
                          activeShiftRecord?.lateMinutes ??
                          0
                      )}
                    </span>
                  ) : (activeShiftRecord?.lateMinutes ?? 0) > 0 &&
                    (activeShiftRecord?.lateOffsetMinutes ?? 0) >=
                      (activeShiftRecord?.lateMinutes ?? 0) ? (
                    <span className="text-emerald-700 dark:text-[#B8F00F] font-semibold">
                      {activeShiftRecord?.lateMinutes}m late covered
                    </span>
                  ) : activeShiftRecord?.status === 'On Time' ? (
                    <span className="text-emerald-700 dark:text-[#B8F00F] font-semibold">
                      On schedule
                    </span>
                  ) : activeShiftRecord?.hoursWorked ? (
                    <span className="text-neutral-700 dark:text-neutral-300">
                      {formatHoursDuration(activeShiftRecord.hoursWorked)}
                    </span>
                  ) : (
                    <span className="text-neutral-400 dark:text-neutral-600">
                      —
                    </span>
                  )}
                </p>
              </div>
            </div>

            {activeShiftRecord &&
              (activeShiftRecord.hoursWorked > 0 ||
                (activeShiftRecord.overtimeMinutes ?? 0) > 0) && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                  {activeShiftRecord.hoursWorked > 0 && (
                    <span>
                      Total duration logged:{' '}
                      <span className="font-mono font-semibold text-[#000000] dark:text-neutral-200 tabular-nums">
                        {formatHoursDuration(activeShiftRecord.hoursWorked)}
                      </span>
                    </span>
                  )}
                  {(activeShiftRecord.overtimeMinutes ?? 0) > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#B8F00F]/20 text-emerald-800 dark:text-[#B8F00F] font-mono font-semibold">
                      {formatOvertimeDuration(
                        activeShiftRecord.overtimeMinutes ?? 0
                      )}
                    </span>
                  )}
                </div>
              )}
          </div>

          {/* Right: Rotating QR Attendance & Geofence Panel */}
          <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-neutral-200 dark:lg:border-[#222222] lg:pl-8">
            <QrAttendanceCard
              todayRecord={activeShiftRecord}
              hasCheckedIn={hasCheckedIn}
              hasCheckedOut={hasCheckedOut}
              isOnLeaveToday={isOnLeaveToday}
              isSundayToday={isSundayToday}
              isHalfDayToday={isHalfDayToday}
              approvedHalfDayToday={approvedHalfDayToday}
            />

            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed pt-2 border-t border-neutral-100 dark:border-[#1E1E1E]">
              Attendance timestamps are recorded once per working day in
              Asia/Karachi (PKT) and automatically evaluated against your{' '}
              <span className="font-mono font-semibold text-[#000000] dark:text-neutral-200">
                {formatTime12(activeEmployee.schedule.startTime)}
              </span>{' '}
              shift start.
            </p>
          </div>
        </div>
      </section>

      {/* Monthly Counters (4-Column Strip) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Days Present ({formatMonthLabel(currentMonthStr).split(' ')[0]})
          </p>
          <p className="text-3xl font-bold text-[#000000] dark:text-white tabular-nums mt-2">
            {monthStats.presentDays}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {monthStats.leaveDays} leave days this month
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            On-Time Arrivals
          </p>
          <p className="text-3xl font-bold text-emerald-700 dark:text-[#B8F00F] tabular-nums mt-2">
            {monthStats.onTimeCount}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            Checked in at or before{' '}
            {formatTime12(activeEmployee.schedule.startTime)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Late Arrivals
          </p>
          <p className="text-3xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {monthStats.lateCount}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {monthStats.totalLateMins} total late mins this month
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Pending Leave Requests
            </p>
            <p className="text-3xl font-bold text-[#000000] dark:text-white tabular-nums mt-2">
              {pendingLeaves}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('leave')}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#B8F00F] hover:opacity-80 self-start"
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Request or Track Leave</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Recent Attendance Snapshot */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Recent Attendance Activity
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#B8F00F] hover:opacity-80 whitespace-nowrap"
          >
            <span>View Full History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-4">Shift</th>
                <th className="py-3 px-4">Check-In</th>
                <th className="py-3 px-4">Check-Out</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Delay</th>
                <th className="py-3 px-6 text-right">Hours Worked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
              {employeeRecords.slice(0, 6).map((rec) => (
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
                          (rec.lateMinutes || 0) - (rec.lateOffsetMinutes || 0)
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
                  <td className="py-3 px-6 text-right font-mono text-xs text-[#000000] dark:text-neutral-200 tabular-nums whitespace-nowrap">
                    {formatHoursDuration(rec.hoursWorked)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
