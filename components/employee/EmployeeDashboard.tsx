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

export default function EmployeeDashboard({
  onNavigate,
}: {
  onNavigate: (section: EmployeeSection) => void;
}) {
  const { activeEmployee, attendanceRecords, leaveRequests } = useApp();

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const todayStr = getKarachiDateStr(now);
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

  const monthStats = useMemo(() => {
    const thisMonth = employeeRecords.filter((r) =>
      r.date.startsWith(currentMonthStr)
    );
    const onTimeCount = thisMonth.filter((r) => r.status === 'On Time').length;
    const lateCount = thisMonth.filter((r) => r.status === 'Late').length;
    const totalLateMins = thisMonth.reduce(
      (sum, r) => sum + (r.lateMinutes || 0),
      0
    );
    const leaveDays = thisMonth.filter(
      (r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave'
    ).length;

    return {
      presentDays: onTimeCount + lateCount,
      onTimeCount,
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

  if (!activeEmployee) return null;

  const isOnLeaveToday =
    todayRecord?.status === 'Paid Leave' ||
    todayRecord?.status === 'Unpaid Leave';
  const hasCheckedIn = Boolean(todayRecord?.checkInTime);
  const hasCheckedOut = Boolean(todayRecord?.checkOutTime);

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
            {activeEmployee.employeeCode} · {activeEmployee.department} ·{' '}
            {activeEmployee.designation}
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
                  {todayRecord ? (
                    <AttendanceStatusLabel status={todayRecord.status} />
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
                  {todayRecord ? formatTime12(todayRecord.checkInTime) : '—'}
                </p>
              </div>

              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Check-Out
                </p>
                <p className="font-mono text-sm font-semibold text-[#000000] dark:text-white tabular-nums mt-1">
                  {todayRecord ? formatTime12(todayRecord.checkOutTime) : '—'}
                </p>
              </div>

              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Arrival Variance
                </p>
                <p className="font-mono text-sm font-medium tabular-nums mt-1">
                  {todayRecord?.lateMinutes ? (
                    <span className="text-amber-700 dark:text-amber-400">
                      {formatLateDuration(todayRecord.lateMinutes)}
                    </span>
                  ) : todayRecord?.status === 'On Time' ? (
                    <span className="text-emerald-700 dark:text-[#B8F00F] font-semibold">
                      On schedule
                    </span>
                  ) : todayRecord?.hoursWorked ? (
                    <span className="text-neutral-700 dark:text-neutral-300">
                      {formatHoursDuration(todayRecord.hoursWorked)}
                    </span>
                  ) : (
                    <span className="text-neutral-400 dark:text-neutral-600">
                      —
                    </span>
                  )}
                </p>
              </div>
            </div>

            {todayRecord && todayRecord.hoursWorked > 0 && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Total duration logged today:{' '}
                <span className="font-mono font-semibold text-[#000000] dark:text-neutral-200 tabular-nums">
                  {formatHoursDuration(todayRecord.hoursWorked)}
                </span>
              </p>
            )}
          </div>

          {/* Right: Rotating QR Attendance & Geofence Panel */}
          <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-neutral-200 dark:lg:border-[#222222] lg:pl-8">
            <QrAttendanceCard
              todayRecord={todayRecord}
              hasCheckedIn={hasCheckedIn}
              hasCheckedOut={hasCheckedOut}
              isOnLeaveToday={isOnLeaveToday}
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
                  </td>
                  <td className="py-3 px-4">
                    <AttendanceStatusLabel status={rec.status} />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                    {rec.lateMinutes > 0 ? (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        {formatLateDuration(rec.lateMinutes)}
                      </span>
                    ) : (
                      <span className="text-neutral-400 dark:text-neutral-600">
                        —
                      </span>
                    )}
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
