'use client';

import React, { useMemo, useState } from 'react';
import { CalendarPlus, Trash2, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { LeaveStatus, LeaveType } from '@/types';
import {
  calculateLeaveDays,
  formatDisplayDate,
  formatLocalDate,
} from '@/lib/timeUtils';
import { LeaveStatusLabel } from '@/components/StatusLabel';

const LEAVE_TYPES: LeaveType[] = [
  'Annual Leave',
  'Sick Leave',
  'Personal Leave',
  'Emergency Leave',
];

const STATUS_FILTERS: ('All' | LeaveStatus)[] = [
  'All',
  'Pending',
  'Approved - Paid',
  'Approved - Unpaid',
  'Rejected',
];

export default function MyLeaveRequests() {
  const {
    activeEmployee,
    leaveRequests,
    submitLeaveRequest,
    withdrawLeaveRequest,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'All' | LeaveStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);

  const todayStr = formatLocalDate(new Date());
  const [leaveType, setLeaveType] = useState<LeaveType>('Annual Leave');
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [days, setDays] = useState<number>(1);
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string>('');

  const handleStartDateChange = (nextStart: string) => {
    const nextEnd = endDate < nextStart ? nextStart : endDate;
    setStartDate(nextStart);
    setEndDate(nextEnd);
    const computed = calculateLeaveDays(nextStart, nextEnd);
    if (computed > 0) setDays(computed);
  };

  const handleEndDateChange = (nextEnd: string) => {
    setEndDate(nextEnd);
    const computed = calculateLeaveDays(startDate, nextEnd);
    if (computed > 0) setDays(computed);
  };

  const myRequests = useMemo(() => {
    if (!activeEmployee) return [];
    return leaveRequests
      .filter((r) => r.employeeId === activeEmployee.id)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [leaveRequests, activeEmployee]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'All') return myRequests;
    return myRequests.filter((r) => r.status === statusFilter);
  }, [myRequests, statusFilter]);

  const counts = useMemo(() => {
    return {
      pending: myRequests.filter((r) => r.status === 'Pending').length,
      approvedPaid: myRequests.filter((r) => r.status === 'Approved - Paid')
        .length,
      approvedUnpaid: myRequests.filter((r) => r.status === 'Approved - Unpaid')
        .length,
      rejected: myRequests.filter((r) => r.status === 'Rejected').length,
    };
  }, [myRequests]);

  if (!activeEmployee) return null;

  const handleOpenModal = () => {
    setLeaveType('Annual Leave');
    setStartDate(todayStr);
    setEndDate(todayStr);
    setDays(1);
    setReason('');
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError('');
    if (!startDate || !endDate) {
      setFormError('Please select both start and end dates.');
      return;
    }
    if (endDate < startDate) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }
    if (!days || days <= 0) {
      setFormError('Leave duration must be at least 1 day.');
      return;
    }
    if (!reason.trim()) {
      setFormError('Please provide a brief reason for your leave request.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitLeaveRequest({
        employeeId: activeEmployee.id,
        leaveType,
        startDate,
        endDate,
        days,
        reason: reason.trim(),
      });
      if (!res.ok) {
        setFormError(res.error ?? 'Failed to submit leave request.');
        return;
      }
      setModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    setActionError('');
    const res = await withdrawLeaveRequest(id);
    if (!res.ok) {
      setActionError(res.error ?? 'Failed to withdraw leave request.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      {actionError && (
        <div
          role="alert"
          className="px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl"
        >
          {actionError}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            My Leave Requests
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Submit time-off requests and track approval status across paid and
            unpaid categories.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors whitespace-nowrap shrink-0"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Request Leave</span>
        </button>
      </div>

      {/* 4-Column Leave Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Pending Review
          </p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1.5">
            {counts.pending}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Approved - Paid
          </p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-[#B8F00F] tabular-nums mt-1.5">
            {counts.approvedPaid}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Approved - Unpaid
          </p>
          <p className="text-2xl font-bold text-[#0023BC] dark:text-[#6B8CFF] tabular-nums mt-1.5">
            {counts.approvedUnpaid}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Rejected
          </p>
          <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1.5">
            {counts.rejected}
          </p>
        </div>
      </div>

      {/* Status Filter */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-3 flex items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Filter leave requests by status"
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
      </div>

      {/* Leave Requests Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        {filteredRequests.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#000000] dark:text-white">
              No leave requests found
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Submit a new leave request or switch the status filter above.
            </p>
            <button
              type="button"
              onClick={handleOpenModal}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99]"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Request Leave</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6">Leave Type</th>
                  <th className="py-3 px-4">Date Range</th>
                  <th className="py-3 px-4 text-right">Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {filteredRequests.map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                  >
                    <td className="py-3.5 px-6 font-medium text-[#000000] dark:text-white whitespace-nowrap">
                      {req.leaveType}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      {formatDisplayDate(req.startDate)}
                      {req.endDate !== req.startDate
                        ? ` – ${formatDisplayDate(req.endDate)}`
                        : ''}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                      {req.days} {req.days === 1 ? 'day' : 'days'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-400 max-w-xs">
                      <p className="line-clamp-2">{req.reason}</p>
                      {req.reviewerNote && (
                        <p className="text-neutral-400 dark:text-neutral-500 mt-0.5">
                          Note: {req.reviewerNote}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                      {formatDisplayDate(req.submittedAt)}
                    </td>
                    <td className="py-3.5 px-4">
                      <LeaveStatusLabel status={req.status} />
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {req.status === 'Pending' ? (
                        <button
                          type="button"
                          onClick={() => void handleWithdraw(req.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Withdraw</span>
                        </button>
                      ) : (
                        <span className="text-xs text-neutral-400 dark:text-neutral-600">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submit Leave Request Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between">
              <h2
                id="leave-modal-title"
                className="text-lg font-bold text-[#000000] dark:text-white"
              >
                Submit Leave Request
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Leave Type
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                >
                  {LEAVE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  <span>Calculated Leave Duration</span>
                  <span className="font-mono font-bold text-[#0023BC] dark:text-[#B8F00F] tabular-nums">
                    {days} {days === 1 ? 'day' : 'days'}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Counts business days (Mon–Fri) automatically, falling back to
                  calendar days for weekend-only ranges.
                  {startDate.slice(0, 7) !== endDate.slice(0, 7)
                    ? ' Spans two months — each date is recorded in its respective month.'
                    : ''}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Reason
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide brief context for your manager..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] resize-none"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
