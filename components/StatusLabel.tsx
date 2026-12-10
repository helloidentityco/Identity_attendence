'use client';

import React from 'react';
import {
  AlertCircle,
  CalendarCheck,
  CalendarX,
  CheckCircle2,
  Clock,
  Hourglass,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import { AttendanceStatus, EmployeeStatus, LeaveStatus } from '@/types';

export function AttendanceStatusLabel({
  status,
}: {
  status: AttendanceStatus;
}) {
  switch (status) {
    case 'On Time':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>On Time</span>
        </span>
      );
    case 'Late':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Late</span>
        </span>
      );
    case 'Late Covered':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Late Covered</span>
        </span>
      );
    case 'Half-Day':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 dark:text-purple-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Half-Day</span>
        </span>
      );
    case 'Paid Half Day':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Paid Half Day</span>
        </span>
      );
    case 'Unpaid Half Day':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 dark:text-purple-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Unpaid Half Day</span>
        </span>
      );
    case 'Paid Leave':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#6B8CFF] whitespace-nowrap">
          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Paid Leave</span>
        </span>
      );
    case 'Unpaid Leave':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
          <CalendarX className="w-3.5 h-3.5 shrink-0" />
          <span>Unpaid Leave</span>
        </span>
      );
    case 'Absent':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Absent</span>
        </span>
      );
  }
}

export function LeaveStatusLabel({ status }: { status: LeaveStatus }) {
  switch (status) {
    case 'Pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <Hourglass className="w-3.5 h-3.5 shrink-0" />
          <span>Pending</span>
        </span>
      );
    case 'Approved - Paid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Approved - Paid</span>
        </span>
      );
    case 'Approved - Unpaid':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0023BC] dark:text-[#6B8CFF] whitespace-nowrap">
          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Approved - Unpaid</span>
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Rejected</span>
        </span>
      );
  }
}

export function EmployeeStatusLabel({ status }: { status: EmployeeStatus }) {
  if (status === 'Active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Active</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
      <MinusCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Inactive</span>
    </span>
  );
}
