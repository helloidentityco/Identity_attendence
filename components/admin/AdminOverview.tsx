'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { AdminSection } from '@/types';
import {
  formatDisplayDate,
  formatHoursDuration,
  formatLateDuration,
  formatLocalDate,
  formatLocalMonth,
  formatMonthLabel,
  formatShiftRange,
  formatTime12,
} from '@/lib/timeUtils';
import { AttendanceStatusLabel } from '@/components/StatusLabel';
import ManualAttendanceModal from '@/components/admin/ManualAttendanceModal';
import AdminExpenseAnalytics from '@/components/admin/AdminExpenseAnalytics';

export default function AdminOverview({
  onNavigate,
}: {
  onNavigate: (section: AdminSection) => void;
}) {
  const {
    employees,
    attendanceRecords,
    leaveRequests,
    markManualAttendance,
  } = useApp();

  const [modalTarget, setModalTarget] = useState<{
    employeeId?: string;
    date?: string;
    status?: 'On Time' | 'Absent';
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const todayStr = formatLocalDate(new Date());
  const currentMonthStr = formatLocalMonth(new Date());

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Active'),
    [employees]
  );

  const todayRecords = useMemo(
    () => attendanceRecords.filter((r) => r.date === todayStr),
    [attendanceRecords, todayStr]
  );

  const monthRecords = useMemo(
    () =>
      attendanceRecords.filter((r) => r.date.startsWith(currentMonthStr)),
    [attendanceRecords, currentMonthStr]
  );

  const stats = useMemo(() => {
    const presentTodayCount = todayRecords.filter(
      (r) => r.status === 'On Time' || r.status === 'Late'
    ).length;
    const onTimeTodayCount = todayRecords.filter(
      (r) => r.status === 'On Time'
    ).length;
    const lateTodayCount = todayRecords.filter(
      (r) => r.status === 'Late'
    ).length;
    const absentTodayCount = todayRecords.filter(
      (r) => r.status === 'Absent'
    ).length;
    const leaveTodayCount = todayRecords.filter(
      (r) => r.status === 'Paid Leave' || r.status === 'Unpaid Leave'
    ).length;
    const monthLateCount = monthRecords.filter((r) => r.status === 'Late').length;
    const pendingLeaves = leaveRequests.filter(
      (l) => l.status === 'Pending'
    ).length;

    return {
      presentTodayCount,
      onTimeTodayCount,
      lateTodayCount,
      absentTodayCount,
      leaveTodayCount,
      monthLateCount,
      pendingLeaves,
    };
  }, [todayRecords, monthRecords, leaveRequests]);

  const rosterRows = useMemo(() => {
    return activeEmployees.map((emp) => {
      const record = todayRecords.find((r) => r.employeeId === emp.id);
      return { emp, record };
    });
  }, [activeEmployees, todayRecords]);

  const handleQuickMark = async (
    employeeId: string,
    employeeName: string,
    status: 'On Time' | 'Absent'
  ) => {
    const res = await markManualAttendance({
      employeeId,
      date: todayStr,
      status,
    });
    if (!res.ok) {
      showFeedback(res.error ?? 'Failed to save attendance record.');
      return;
    }
    showFeedback(
      `${employeeName} marked ${status === 'On Time' ? 'Present (On Time)' : 'Absent'} for today.`
    );
  };

  const awaitingCount = Math.max(
    0,
    activeEmployees.length -
      stats.presentTodayCount -
      stats.absentTodayCount -
      stats.leaveTodayCount
  );

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {formatDisplayDate(todayStr)} · {formatMonthLabel(currentMonthStr)}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white mt-1">
            Workforce Operations Overview
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setModalTarget({ date: todayStr })}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#000000] bg-[#B8F00F] rounded-lg hover:bg-[#A7DB0D] transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('leaves')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
          >
            <span>Leave Queue ({stats.pendingLeaves})</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('schedules')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Schedules</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payroll')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors whitespace-nowrap"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Payroll Management</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Active Workforce
          </p>
          <p className="text-3xl font-bold text-[#000000] dark:text-white tabular-nums mt-2">
            {activeEmployees.length}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {employees.length} total directory profiles
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Present Today
          </p>
          <p className="text-3xl font-bold text-[#0023BC] dark:text-[#B8F00F] tabular-nums mt-2">
            {stats.presentTodayCount}
            <span className="text-base font-normal text-neutral-400 dark:text-neutral-500">
              /{activeEmployees.length}
            </span>
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {stats.onTimeTodayCount} on time · {awaitingCount} awaiting
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Late Arrivals Today
          </p>
          <p className="text-3xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {stats.lateTodayCount}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {stats.monthLateCount} late events this month
          </p>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Absent Today
          </p>
          <p className="text-3xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-2">
            {stats.absentTodayCount}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
            {stats.leaveTodayCount} on leave · {stats.pendingLeaves} pending
            leaves
          </p>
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

      {/* Today's Live Roster Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Today&apos;s Attendance
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Monitor live arrivals or manually mark any employee Present or
              Absent.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#B8F00F] hover:opacity-80 whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Open Employee Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <th className="py-3 px-6">Employee</th>
                <th className="py-3 px-4">Assigned Shift</th>
                <th className="py-3 px-4">Check-In</th>
                <th className="py-3 px-4">Check-Out</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Duration / Delay</th>
                <th className="py-3 px-6 text-right">Manual Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
              {rosterRows.map(({ emp, record }) => {
                const isMarkedOnTime = record?.status === 'On Time';
                const isMarkedAbsent = record?.status === 'Absent';

                return (
                  <tr
                    key={emp.id}
                    className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                  >
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-[#000000] dark:text-white">
                        {emp.name}
                      </div>
                      <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        {emp.employeeCode} · {emp.designation}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      {formatShiftRange(
                        emp.schedule.startTime,
                        emp.schedule.endTime
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                      {record ? formatTime12(record.checkInTime) : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                      {record ? formatTime12(record.checkOutTime) : '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      {record ? (
                        <AttendanceStatusLabel status={record.status} />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Not Checked In</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                      {record?.lateMinutes ? (
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          {formatLateDuration(record.lateMinutes)}
                        </span>
                      ) : record?.hoursWorked ? (
                        <span className="text-neutral-700 dark:text-neutral-300">
                          {formatHoursDuration(record.hoursWorked)}
                        </span>
                      ) : (
                        <span className="text-neutral-400 dark:text-neutral-600">
                          —
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickMark(emp.id, emp.name, 'On Time')
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                            isMarkedOnTime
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
                            handleQuickMark(emp.id, emp.name, 'Absent')
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                            isMarkedAbsent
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
                              employeeId: emp.id,
                              date: todayStr,
                              status: isMarkedAbsent ? 'Absent' : 'On Time',
                            })
                          }
                          title={`Adjust attendance times for ${emp.name}`}
                          aria-label={`Adjust attendance times for ${emp.name}`}
                          className="p-1.5 text-neutral-500 dark:text-neutral-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:text-[#0023BC] dark:hover:text-[#B8F00F] hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Office Budget & Expense Analytics */}
      <AdminExpenseAnalytics onManageExpenses={() => onNavigate('expenses')} />

      {modalTarget && (
        <ManualAttendanceModal
          initialEmployeeId={modalTarget.employeeId}
          initialDate={modalTarget.date}
          initialStatus={modalTarget.status}
          onClose={() => setModalTarget(null)}
          onSaved={showFeedback}
        />
      )}
    </div>
  );
}
