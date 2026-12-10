'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarOff,
  CheckCircle2,
  Clock,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { ManualAttendanceInput, useApp } from '@/context/AppContext';
import { AttendanceStatus, LeaveType } from '@/types';
import {
  computeHalfDayDefaultEnd,
  computeManualPresentPreview,
  formatLocalDate,
  formatShiftRange,
  timeToMinutes,
} from '@/lib/timeUtils';

type ModalStatusMode = 'Present' | 'Absent' | 'Leave' | 'HalfDay';
type PayMode = 'paid' | 'unpaid';

const LEAVE_TYPE_OPTIONS: LeaveType[] = [
  'Annual Leave',
  'Sick Leave',
  'Casual Leave',
  'Personal Leave',
  'Emergency Leave',
];

interface ManualAttendanceModalProps {
  initialEmployeeId?: string;
  initialDate?: string;
  initialStatus?: AttendanceStatus;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

function isHalfDayStatus(status?: AttendanceStatus): boolean {
  return (
    status === 'Paid Half Day' ||
    status === 'Unpaid Half Day' ||
    status === 'Half-Day'
  );
}

export default function ManualAttendanceModal({
  initialEmployeeId,
  initialDate,
  initialStatus,
  onClose,
  onSaved,
}: ManualAttendanceModalProps) {
  const {
    currentUser,
    employees,
    attendanceRecords,
    markManualAttendance,
    deleteAttendanceLog,
  } = useApp();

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
    const srcStatus = initialStatus ?? initialRecord?.status;
    if (srcStatus === 'Paid Leave' || srcStatus === 'Unpaid Leave') {
      return 'Leave';
    }
    if (isHalfDayStatus(srcStatus)) {
      return 'HalfDay';
    }
    if (srcStatus === 'Absent') return 'Absent';
    return 'Present';
  };

  const resolvedInitialLeavePay = (): PayMode => {
    const srcStatus = initialStatus ?? initialRecord?.status;
    return srcStatus === 'Unpaid Leave' ? 'unpaid' : 'paid';
  };

  const resolvedInitialHalfDayPay = (): PayMode => {
    const srcStatus = initialStatus ?? initialRecord?.status;
    return srcStatus === 'Unpaid Half Day' ? 'unpaid' : 'paid';
  };

  const defaultShiftStart = initialEmp?.schedule.startTime ?? '09:00';
  const defaultShiftEnd = initialEmp?.schedule.endTime ?? '17:00';

  const [employeeId, setEmployeeId] = useState(defaultEmployeeId);
  const [date, setDate] = useState(defaultDate);
  const [statusMode, setStatusMode] =
    useState<ModalStatusMode>(resolvedInitialMode);
  const [leaveType, setLeaveType] = useState<LeaveType>(
    initialRecord?.leaveType ?? 'Annual Leave'
  );
  const [leavePayType, setLeavePayType] = useState<PayMode>(
    resolvedInitialLeavePay
  );
  const [halfDayPayType, setHalfDayPayType] = useState<PayMode>(
    resolvedInitialHalfDayPay
  );
  const [checkInTime, setCheckInTime] = useState(
    initialRecord?.checkInTime ?? defaultShiftStart
  );
  const [checkOutTime, setCheckOutTime] = useState(
    initialRecord?.checkOutTime ?? defaultShiftEnd
  );
  const [halfDayFromTime, setHalfDayFromTime] = useState(() =>
    isHalfDayStatus(initialRecord?.status) && initialRecord?.checkInTime
      ? initialRecord.checkInTime
      : defaultShiftStart
  );
  const [halfDayToTime, setHalfDayToTime] = useState(() =>
    isHalfDayStatus(initialRecord?.status) && initialRecord?.checkOutTime
      ? initialRecord.checkOutTime
      : computeHalfDayDefaultEnd(defaultShiftStart, defaultShiftEnd)
  );
  const [notes, setNotes] = useState(initialRecord?.notes ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const selectedEmployee = employees.find((e) => e.id === employeeId);
  const existingForSelection = findExisting(employeeId, date);

  const presentPreview = useMemo(() => {
    const shiftStart = selectedEmployee?.schedule.startTime ?? '09:00';
    const shiftEnd = selectedEmployee?.schedule.endTime ?? '17:00';
    if (!checkInTime) {
      return { label: 'On Time · 0 mins late' };
    }
    return computeManualPresentPreview({
      checkInTime,
      checkOutTime,
      shiftStart,
      shiftEnd,
      graceMinutes: selectedEmployee?.graceMinutes ?? 0,
    });
  }, [checkInTime, checkOutTime, selectedEmployee]);

  if (currentUser?.role !== 'admin') {
    return null;
  }

  const syncFieldsForSelection = (nextEmpId: string, nextDate: string) => {
    const emp = employees.find((e) => e.id === nextEmpId);
    const rec = findExisting(nextEmpId, nextDate);
    const sStart = emp?.schedule.startTime ?? '09:00';
    const sEnd = emp?.schedule.endTime ?? '17:00';

    setCheckInTime(rec?.checkInTime ?? sStart);
    setCheckOutTime(rec?.checkOutTime ?? sEnd);
    setHalfDayFromTime(
      isHalfDayStatus(rec?.status) && rec?.checkInTime
        ? rec.checkInTime
        : sStart
    );
    setHalfDayToTime(
      isHalfDayStatus(rec?.status) && rec?.checkOutTime
        ? rec.checkOutTime
        : computeHalfDayDefaultEnd(sStart, sEnd)
    );

    if (rec?.status === 'Paid Leave' || rec?.status === 'Unpaid Leave') {
      setStatusMode('Leave');
      setLeavePayType(rec.status === 'Unpaid Leave' ? 'unpaid' : 'paid');
      setLeaveType(rec.leaveType ?? 'Annual Leave');
    } else if (isHalfDayStatus(rec?.status)) {
      setStatusMode('HalfDay');
      setHalfDayPayType(
        rec?.status === 'Unpaid Half Day' ? 'unpaid' : 'paid'
      );
    } else if (rec?.status === 'Absent') {
      setStatusMode('Absent');
    } else if (rec?.status === 'On Time' || rec?.status === 'Late') {
      setStatusMode('Present');
    }

    setNotes(rec?.notes ?? '');
    setConfirmDelete(false);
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

  const handleSelectHalfDayMode = () => {
    setStatusMode('HalfDay');
    if (!halfDayFromTime || !halfDayToTime) {
      const sStart = selectedEmployee?.schedule.startTime ?? '09:00';
      const sEnd = selectedEmployee?.schedule.endTime ?? '17:00';
      setHalfDayFromTime(sStart);
      setHalfDayToTime(computeHalfDayDefaultEnd(sStart, sEnd));
    }
  };

  const handleDelete = async () => {
    if (!existingForSelection || isDeleting || isSaving) return;
    setError('');
    setIsDeleting(true);
    try {
      const res = await deleteAttendanceLog(existingForSelection.id);
      if (!res.ok) {
        setError(res.error ?? 'Failed to delete attendance record.');
        return;
      }
      onSaved?.(
        `Deleted attendance log for ${selectedEmployee?.name ?? 'Employee'} on ${date}.`
      );
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isDeleting) return;
    setError('');

    if (!employeeId) {
      setError('Please select an employee.');
      return;
    }
    if (!date) {
      setError('Please choose a date.');
      return;
    }

    if (statusMode === 'Present') {
      if (!checkInTime) {
        setError('Please provide a check-in time.');
        return;
      }
      if (
        checkOutTime &&
        timeToMinutes(checkOutTime) === timeToMinutes(checkInTime)
      ) {
        setError('Check-out time must differ from check-in time.');
        return;
      }
    }

    if (statusMode === 'HalfDay') {
      if (!halfDayFromTime || !halfDayToTime) {
        setError('Please provide both Half Day From and To times.');
        return;
      }
      if (
        timeToMinutes(halfDayToTime) === timeToMinutes(halfDayFromTime)
      ) {
        setError('Half Day To time must differ from From time.');
        return;
      }
    }

    if (statusMode === 'Leave' && !LEAVE_TYPE_OPTIONS.includes(leaveType)) {
      setError('Please select a valid leave type.');
      return;
    }

    const payload: ManualAttendanceInput =
      statusMode === 'HalfDay'
        ? {
            employeeId,
            date,
            status:
              halfDayPayType === 'unpaid' ? 'Unpaid Half Day' : 'Paid Half Day',
            checkInTime: halfDayFromTime,
            checkOutTime: halfDayToTime,
            notes,
          }
        : statusMode === 'Leave'
          ? {
              employeeId,
              date,
              status:
                leavePayType === 'unpaid' ? 'Unpaid Leave' : 'Paid Leave',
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
                checkOutTime: checkOutTime || null,
                notes,
              };

    setIsSaving(true);
    try {
      const res = await markManualAttendance(payload);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save attendance record.');
        return;
      }
      const savedStatus = res.record?.status ?? payload.status;
      const label =
        statusMode === 'Leave'
          ? `${leaveType} (${savedStatus})`
          : statusMode === 'HalfDay'
            ? `${savedStatus} (${halfDayFromTime}–${halfDayToTime})`
            : savedStatus;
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
              Set an employee as Present, Absent, Leave, or Half Day for any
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
                  {selectedEmployee.graceMinutes > 0
                    ? ` · ${selectedEmployee.graceMinutes}m grace`
                    : ''}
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

          {/* 4-Option 2x2 Status Choice */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Attendance Status
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStatusMode('Present')}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 ${
                  statusMode === 'Present'
                    ? 'border-[#0023BC] dark:border-[#B8F00F] bg-[#B8F00F]/15 dark:bg-[#B8F00F]/10'
                    : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                }`}
              >
                <UserCheck className="w-4 h-4 text-emerald-700 dark:text-[#B8F00F] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#000000] dark:text-white">
                    Present
                  </p>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 truncate">
                    {presentPreview.label}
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

              <button
                type="button"
                onClick={handleSelectHalfDayMode}
                className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 ${
                  statusMode === 'HalfDay'
                    ? 'border-sky-600 dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/35'
                    : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                }`}
              >
                <Clock className="w-4 h-4 text-sky-700 dark:text-sky-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#000000] dark:text-white">
                    Half Day
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Paid/Unpaid · custom time range
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Mode-specific controls */}
          {statusMode === 'Present' ? (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-4">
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
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Evaluated status:{' '}
                <strong className="text-[#000000] dark:text-white">
                  {presentPreview.label}
                </strong>
              </p>
            </div>
          ) : statusMode === 'HalfDay' ? (
            <div className="space-y-3 pt-1">
              <div>
                <p className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Half Day Pay Type
                </p>
                <div
                  role="group"
                  aria-label="Half Day pay type"
                  className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => setHalfDayPayType('paid')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      halfDayPayType === 'paid'
                        ? 'bg-[#0023BC] text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                    }`}
                  >
                    Paid Half Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setHalfDayPayType('unpaid')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      halfDayPayType === 'unpaid'
                        ? 'bg-purple-600 text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                    }`}
                  >
                    Unpaid Half Day
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="manual-att-halfday-from"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Half Day From Time
                  </label>
                  <input
                    id="manual-att-halfday-from"
                    type="time"
                    value={halfDayFromTime}
                    onChange={(e) => setHalfDayFromTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-att-halfday-to"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                  >
                    Half Day To Time
                  </label>
                  <input
                    id="manual-att-halfday-to"
                    type="time"
                    value={halfDayToTime}
                    onChange={(e) => setHalfDayToTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Half Day records custom hours with no salary deduction, no late
                penalty, and no overtime.
              </p>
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
                statusMode === 'Present'
                  ? 'e.g. Verified on-site attendance'
                  : statusMode === 'Leave'
                    ? 'e.g. Approved verbally by HR'
                    : statusMode === 'HalfDay'
                      ? 'e.g. Approved half-day shift'
                      : 'e.g. Unplanned absence'
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            />
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 dark:border-[#222222]">
            <div>
              {existingForSelection &&
                (confirmDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isDeleting || isSaving}
                      onClick={() => void handleDelete()}
                      className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60 transition-colors"
                    >
                      {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-[#000000] dark:hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSaving || isDeleting}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Attendance</span>
                  </button>
                ))}
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || isDeleting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Save Attendance'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
