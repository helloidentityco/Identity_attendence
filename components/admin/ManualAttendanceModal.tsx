'use client';

import React, { useMemo, useState } from 'react';
import { CalendarOff, CheckCircle2, UserCheck, UserX, X } from 'lucide-react';
import { ManualAttendanceInput, useApp } from '@/context/AppContext';
import { LeaveType } from '@/types';
import {
  formatLocalDate,
  formatShiftRange,
  timeToMinutes,
} from '@/lib/timeUtils';

type ModalStatusMode = 'On Time' | 'Absent' | 'Leave';
type LeavePayMode = 'paid' | 'unpaid';

const LEAVE_TYPE_OPTIONS: LeaveType[] = [
  'Annual Leave',
  'Sick Leave',
  'Personal Leave',
  'Emergency Leave',
];

interface ManualAttendanceModalProps {
  initialEmployeeId?: string;
  initialDate?: string;
  initialStatus?: 'On Time' | 'Absent' | 'Paid Leave' | 'Unpaid Leave';
  onClose: () => void;
  onSaved?: (message: string) => void;
}

export default function ManualAttendanceModal({
  initialEmployeeId,
  initialDate,
  initialStatus,
  onClose,
  onSaved,
}: ManualAttendanceModalProps) {
  const { currentUser, employees, attendanceRecords, markManualAttendance } =
    useApp();

  const defaultEmployeeId = useMemo(() => {
    if (
      initialEmployeeId &&
      employees.some((e) => e.id === initialEmployeeId)
    ) {
      return initialEmployeeId;
    }
    return (
      employees.find((e) => e.status === 'Active')?.id ?? employees[0]?.id ?? ''
    );
  }, [initialEmployeeId, employees]);

  const defaultDate = initialDate || formatLocalDate(new Date());

  const findExisting = (empId: string, d: string) =>
    attendanceRecords.find((r) => r.employeeId === empId && r.date === d);

  const initialRecord = findExisting(defaultEmployeeId, defaultDate);
  const initialEmp = employees.find((e) => e.id === defaultEmployeeId);

  const resolvedInitialMode = (): ModalStatusMode => {
    if (initialStatus === 'Paid Leave' || initialStatus === 'Unpaid Leave') {
      return 'Leave';
    }
    if (initialStatus === 'Absent') return 'Absent';
    if (initialStatus === 'On Time') return 'On Time';
    if (
      initialRecord?.status === 'Paid Leave' ||
      initialRecord?.status === 'Unpaid Leave'
    ) {
      return 'Leave';
    }
    if (initialRecord?.status === 'Absent') return 'Absent';
    return 'On Time';
  };

  const resolvedInitialPayType = (): LeavePayMode => {
    if (
      initialStatus === 'Unpaid Leave' ||
      initialRecord?.status === 'Unpaid Leave'
    ) {
      return 'unpaid';
    }
    return 'paid';
  };

  const [employeeId, setEmployeeId] = useState(defaultEmployeeId);
  const [date, setDate] = useState(defaultDate);
  const [statusMode, setStatusMode] =
    useState<ModalStatusMode>(resolvedInitialMode);
  const [leaveType, setLeaveType] = useState<LeaveType>(
    initialRecord?.leaveType ?? 'Annual Leave'
  );
  const [leavePayType, setLeavePayType] = useState<LeavePayMode>(
    resolvedInitialPayType
  );
  const [checkInTime, setCheckInTime] = useState(
    initialRecord?.checkInTime ?? initialEmp?.schedule.startTime ?? '09:00'
  );
  const [checkOutTime, setCheckOutTime] = useState(
    initialRecord?.checkOutTime ?? initialEmp?.schedule.endTime ?? '17:00'
  );
  const [notes, setNotes] = useState(initialRecord?.notes ?? '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  if (currentUser?.role !== 'admin') {
    return null;
  }

  const selectedEmployee = employees.find((e) => e.id === employeeId);
  const existingForSelection = findExisting(employeeId, date);

  const syncFieldsForSelection = (nextEmpId: string, nextDate: string) => {
    const emp = employees.find((e) => e.id === nextEmpId);
    const rec = findExisting(nextEmpId, nextDate);
    setCheckInTime(rec?.checkInTime ?? emp?.schedule.startTime ?? '09:00');
    setCheckOutTime(rec?.checkOutTime ?? emp?.schedule.endTime ?? '17:00');
    if (rec?.status === 'Paid Leave' || rec?.status === 'Unpaid Leave') {
      setStatusMode('Leave');
      setLeavePayType(rec.status === 'Unpaid Leave' ? 'unpaid' : 'paid');
      setLeaveType(rec.leaveType ?? 'Annual Leave');
    } else if (rec?.status === 'Absent') {
      setStatusMode('Absent');
    } else if (rec?.status === 'On Time') {
      setStatusMode('On Time');
    }
    setNotes(rec?.notes ?? '');
    setError('');
  };

  const handleEmployeeChange = (nextEmpId: string) => {
    setEmployeeId(nextEmpId);
    syncFieldsForSelection(nextEmpId, date);
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    syncFieldsForSelection(employeeId, nextDate);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setError('');

    if (!employeeId) {
      setError('Please select an employee.');
      return;
    }
    if (!date) {
      setError('Please choose a date.');
      return;
    }

    if (statusMode === 'On Time') {
      if (!checkInTime || !checkOutTime) {
        setError('Please provide both check-in and check-out times.');
        return;
      }
      if (timeToMinutes(checkOutTime) === timeToMinutes(checkInTime)) {
        setError('Check-out time must differ from check-in time.');
        return;
      }
    }

    if (statusMode === 'Leave' && !LEAVE_TYPE_OPTIONS.includes(leaveType)) {
      setError('Please select a valid leave type.');
      return;
    }

    const payload: ManualAttendanceInput =
      statusMode === 'Leave'
        ? {
            employeeId,
            date,
            status: leavePayType === 'unpaid' ? 'Unpaid Leave' : 'Paid Leave',
            leaveType,
            checkInTime: null,
            checkOutTime: null,
            notes,
          }
        : statusMode === 'Absent'
          ? {
              employeeId,
              date,
              status: 'Absent',
              checkInTime: null,
              checkOutTime: null,
              notes,
            }
          : {
              employeeId,
              date,
              status: 'On Time',
              checkInTime,
              checkOutTime,
              notes,
            };

    setIsSaving(true);
    try {
      const res = await markManualAttendance(payload);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save attendance record.');
        return;
      }
      const label =
        statusMode === 'Leave'
          ? `${leaveType} (${leavePayType === 'unpaid' ? 'Unpaid Leave' : 'Paid Leave'})`
          : statusMode === 'On Time'
            ? 'Present (On Time)'
            : 'Absent';
      onSaved?.(
        `${selectedEmployee?.name ?? 'Employee'} marked ${label} for ${date}.`
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-attendance-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between shrink-0">
          <div>
            <h2
              id="manual-attendance-title"
              className="text-lg font-bold text-[#000000] dark:text-white"
            >
              Mark Manual Attendance
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Set an employee as Present (On Time), Absent, or on Leave for any
              date.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="manual-att-employee"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Employee
              </label>
              <select
                id="manual-att-employee"
                value={employeeId}
                onChange={(e) => handleEmployeeChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="manual-att-date"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Date
              </label>
              <input
                id="manual-att-date"
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>

          {selectedEmployee && (
            <div className="px-3.5 py-2.5 text-xs bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg flex flex-wrap items-center justify-between gap-2">
              <span className="text-neutral-600 dark:text-neutral-400">
                Assigned Shift:{' '}
                <strong className="font-mono text-[#000000] dark:text-white tabular-nums">
                  {formatShiftRange(
                    selectedEmployee.schedule.startTime,
                    selectedEmployee.schedule.endTime
                  )}
                </strong>
              </span>
              <span className="text-neutral-500 dark:text-neutral-400">
                Current:{' '}
                <strong className="text-[#000000] dark:text-white">
                  {existingForSelection?.status ?? 'No log yet'}
                  {existingForSelection?.leaveType
                    ? ` (${existingForSelection.leaveType})`
                    : ''}
                </strong>
              </span>
            </div>
          )}

          {/* 3-Option Status Choice */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Attendance Status
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setStatusMode('On Time')}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 ${
                  statusMode === 'On Time'
                    ? 'border-[#0023BC] dark:border-[#B8F00F] bg-[#B8F00F]/15 dark:bg-[#B8F00F]/10'
                    : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                }`}
              >
                <UserCheck className="w-4 h-4 text-emerald-700 dark:text-[#B8F00F] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#000000] dark:text-white">
                    Present
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    On Time · 0 mins late
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStatusMode('Absent')}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 ${
                  statusMode === 'Absent'
                    ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/40'
                    : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                }`}
              >
                <UserX className="w-4 h-4 text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#000000] dark:text-white">
                    Absent
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Clears timestamps (—)
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStatusMode('Leave')}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 ${
                  statusMode === 'Leave'
                    ? 'border-[#0023BC] dark:border-[#B8F00F] bg-[#0023BC]/10 dark:bg-[#B8F00F]/10'
                    : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                }`}
              >
                <CalendarOff className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#000000] dark:text-white">
                    Leave
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Marks leave · clears timestamps
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Timestamps when Present OR Leave Type + Pay Type when Leave */}
          {statusMode === 'On Time' ? (
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <label
                  htmlFor="manual-att-checkin"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Check-In Time
                </label>
                <input
                  id="manual-att-checkin"
                  type="time"
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
              <div>
                <label
                  htmlFor="manual-att-checkout"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Check-Out Time
                </label>
                <input
                  id="manual-att-checkout"
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
            </div>
          ) : statusMode === 'Leave' ? (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="manual-att-leave-type"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Leave Type
                  </label>
                  <select
                    id="manual-att-leave-type"
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                  >
                    {LEAVE_TYPE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <p className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Leave Pay Type
                  </p>
                  <div
                    role="group"
                    aria-label="Leave pay type"
                    className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg"
                  >
                    <button
                      type="button"
                      onClick={() => setLeavePayType('paid')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        leavePayType === 'paid'
                          ? 'bg-[#0023BC] text-white'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                      }`}
                    >
                      Paid Leave
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeavePayType('unpaid')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        leavePayType === 'unpaid'
                          ? 'bg-rose-600 text-white'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                      }`}
                    >
                      Unpaid Leave
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Marking as Leave clears check-in/check-out times (—) and updates
                payroll leave accounting for this date.
              </p>
            </div>
          ) : (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Marking as Absent clears check-in and check-out times (—) and sets
              late duration to 0 minutes.
            </p>
          )}

          <div>
            <label
              htmlFor="manual-att-notes"
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
            >
              Admin Note (optional)
            </label>
            <input
              id="manual-att-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                statusMode === 'On Time'
                  ? 'e.g. Verified on-site attendance'
                  : statusMode === 'Leave'
                    ? 'e.g. Approved verbally by HR'
                    : 'e.g. Unplanned absence'
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            />
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Saving...' : 'Save Attendance'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
