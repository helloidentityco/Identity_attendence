'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarX,
  CheckCircle2,
  Clock3,
  Pencil,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { HalfDayRequest, LeaveRequest, LeaveStatus } from '@/types';
import {
  computeHoursWorked,
  formatCurrencyExact,
  formatDisplayDate,
  formatHoursDuration,
  formatTime12,
} from '@/lib/timeUtils';
import { expandLeaveDates } from '@/lib/dbMappers';
import { calculateDailyRate } from '@/utils/payroll';
import { LeaveStatusLabel } from '@/components/StatusLabel';

type LeaveFilterTab = 'Pending' | 'Approved' | 'Rejected' | 'All';
type ManagementViewTab = 'full-day' | 'half-day';

export default function LeaveManagement() {
  const {
    employees,
    attendanceRecords,
    leaveRequests,
    halfDayRequests,
    reviewLeaveRequest,
    reviewHalfDayRequest,
  } = useApp();

  const [viewTab, setViewTab] = useState<ManagementViewTab>('full-day');
  const [activeTab, setActiveTab] = useState<LeaveFilterTab>('Pending');
  const [reviewingReq, setReviewingReq] = useState<LeaveRequest | null>(null);
  const [decision, setDecision] = useState<Exclude<LeaveStatus, 'Pending'>>(
    'Approved - Paid'
  );
  const [reviewerNote, setReviewerNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // Half-Day Review State
  const [reviewingHalfDay, setReviewingHalfDay] =
    useState<HalfDayRequest | null>(null);
  const [halfDayDecision, setHalfDayDecision] = useState<
    'approve_paid' | 'approve_unpaid' | 'reject'
  >('approve_paid');
  const [halfDayNote, setHalfDayNote] = useState('');
  const [halfDayError, setHalfDayError] = useState('');
  const [isSubmittingHalfDay, setIsSubmittingHalfDay] = useState(false);

  const employeeMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let approvedPaid = 0;
    let approvedUnpaid = 0;
    let rejected = 0;
    leaveRequests.forEach((r) => {
      if (r.status === 'Pending') pending++;
      else if (r.status === 'Approved - Paid') approvedPaid++;
      else if (r.status === 'Approved - Unpaid') approvedUnpaid++;
      else if (r.status === 'Rejected') rejected++;
    });
    return {
      pending,
      approved: approvedPaid + approvedUnpaid,
      approvedPaid,
      approvedUnpaid,
      rejected,
    };
  }, [leaveRequests]);

  const filteredRequests = useMemo(() => {
    return leaveRequests
      .filter((r) => {
        if (activeTab === 'Pending') return r.status === 'Pending';
        if (activeTab === 'Approved')
          return (
            r.status === 'Approved - Paid' || r.status === 'Approved - Unpaid'
          );
        if (activeTab === 'Rejected') return r.status === 'Rejected';
        return true;
      })
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [leaveRequests, activeTab]);

  const openReviewModal = (req: LeaveRequest) => {
    setReviewingReq(req);
    setDecision(req.status === 'Pending' ? 'Approved - Paid' : req.status);
    setReviewerNote(req.reviewerNote ?? '');
    setReviewError('');
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingReq || isSubmittingReview) return;
    setReviewError('');
    setIsSubmittingReview(true);
    try {
      const res = await reviewLeaveRequest(
        reviewingReq.id,
        decision,
        reviewerNote
      );
      if (!res.ok) {
        setReviewError(res.error ?? 'Failed to save leave decision.');
        return;
      }
      setReviewingReq(null);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const reviewingEmployee = reviewingReq
    ? employeeMap.get(reviewingReq.employeeId)
    : undefined;
  const reviewingDailyRate = reviewingEmployee
    ? calculateDailyRate(reviewingEmployee.monthlyBaseSalary)
    : 0;

  const reviewingDates = useMemo(() => {
    if (!reviewingReq) return [];
    return expandLeaveDates(reviewingReq.startDate, reviewingReq.endDate);
  }, [reviewingReq]);

  const reviewingExistingMatches = useMemo(() => {
    if (!reviewingReq || reviewingDates.length === 0) return 0;
    const dateSet = new Set(reviewingDates);
    return attendanceRecords.filter(
      (r) => r.employeeId === reviewingReq.employeeId && dateSet.has(r.date)
    ).length;
  }, [reviewingReq, reviewingDates, attendanceRecords]);

  const spansMultipleMonths = reviewingReq
    ? reviewingReq.startDate.slice(0, 7) !== reviewingReq.endDate.slice(0, 7)
    : false;

  const effectiveLeaveDays = reviewingReq
    ? reviewingDates.length || reviewingReq.days
    : 0;

  const halfDayCounts = useMemo(() => {
    let pending = 0;
    let approvedPaid = 0;
    let approvedUnpaid = 0;
    let rejected = 0;
    halfDayRequests.forEach((r) => {
      if (r.status === 'Pending') pending++;
      else if (r.status === 'Approved - Paid') approvedPaid++;
      else if (r.status === 'Approved - Unpaid') approvedUnpaid++;
      else if (r.status === 'Rejected') rejected++;
    });
    return {
      pending,
      approved: approvedPaid + approvedUnpaid,
      approvedPaid,
      approvedUnpaid,
      rejected,
    };
  }, [halfDayRequests]);

  const filteredHalfDayRequests = useMemo(() => {
    return halfDayRequests
      .filter((r) => {
        if (activeTab === 'Pending') return r.status === 'Pending';
        if (activeTab === 'Approved')
          return (
            r.status === 'Approved - Paid' || r.status === 'Approved - Unpaid'
          );
        if (activeTab === 'Rejected') return r.status === 'Rejected';
        return true;
      })
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [halfDayRequests, activeTab]);

  const openHalfDayReviewModal = (req: HalfDayRequest) => {
    setReviewingHalfDay(req);
    if (req.status === 'Approved - Unpaid') {
      setHalfDayDecision('approve_unpaid');
    } else if (req.status === 'Rejected') {
      setHalfDayDecision('reject');
    } else {
      setHalfDayDecision('approve_paid');
    }
    setHalfDayNote(req.adminNote ?? '');
    setHalfDayError('');
  };

  const handleConfirmHalfDayDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingHalfDay || isSubmittingHalfDay) return;
    setHalfDayError('');
    setIsSubmittingHalfDay(true);
    try {
      const payload =
        halfDayDecision === 'reject'
          ? { decision: 'reject' as const, adminNote: halfDayNote }
          : {
              decision: 'approve' as const,
              payType:
                halfDayDecision === 'approve_unpaid'
                  ? ('unpaid' as const)
                  : ('paid' as const),
              adminNote: halfDayNote,
            };
      const res = await reviewHalfDayRequest(reviewingHalfDay.id, payload);
      if (!res.ok) {
        setHalfDayError(res.error ?? 'Failed to save half-day decision.');
        return;
      }
      setReviewingHalfDay(null);
    } finally {
      setIsSubmittingHalfDay(false);
    }
  };

  const reviewingHalfDayEmployee = reviewingHalfDay
    ? employeeMap.get(reviewingHalfDay.employeeId)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            Leave Management
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Approve full-day leaves or half-day requests as Paid or Unpaid, or
            reject with remarks. Approvals synchronize directly with daily
            attendance logs.
          </p>
        </div>

        {/* Top Switcher Tabs: Full-Day Leaves | Half Day Requests */}
        <div
          role="tablist"
          aria-label="Leave management sections"
          className="inline-flex items-center gap-1 p-1 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'full-day'}
            onClick={() => setViewTab('full-day')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewTab === 'full-day'
                ? 'bg-[#0023BC] text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
            }`}
          >
            <span>Full-Day Leaves</span>
            {counts.pending > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                  viewTab === 'full-day'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {counts.pending}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'half-day'}
            onClick={() => setViewTab('half-day')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewTab === 'half-day'
                ? 'bg-[#0023BC] text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
            }`}
          >
            <Clock3 className="w-3.5 h-3.5" />
            <span>Half Day Requests</span>
            {halfDayCounts.pending > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                  viewTab === 'half-day'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {halfDayCounts.pending}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewTab === 'full-day' ? (
        <>

      {/* 4-Column Summary Strip */}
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
            Approved (Paid)
          </p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-[#B8F00F] tabular-nums mt-1.5">
            {counts.approvedPaid}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Approved (Unpaid)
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

      {/* Filter Tabs */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter leave requests"
          className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg"
        >
          {(
            [
              { id: 'Pending', label: `Pending (${counts.pending})` },
              { id: 'Approved', label: `Approved (${counts.approved})` },
              { id: 'Rejected', label: `Rejected (${counts.rejected})` },
              { id: 'All', label: `All (${leaveRequests.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#0023BC] text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Leave Requests Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        {filteredRequests.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#000000] dark:text-white">
              No {activeTab.toLowerCase()} leave requests
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Switch tabs above to inspect other leave requests.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Date Range</th>
                  <th className="py-3 px-4 text-right">Days</th>
                  <th className="py-3 px-4">Reason &amp; Remarks</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {filteredRequests.map((req) => {
                  const emp = employeeMap.get(req.employeeId);
                  return (
                    <tr
                      key={req.id}
                      className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-[#000000] dark:text-white">
                          {emp?.name ?? 'Unknown'}
                        </div>
                        <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                          {emp?.employeeCode ?? '—'} · {emp?.designation ?? '—'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#000000] dark:text-neutral-200 whitespace-nowrap">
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
                            Admin note: {req.reviewerNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <LeaveStatusLabel status={req.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {req.status === 'Pending' ? (
                          <button
                            type="button"
                            onClick={() => openReviewModal(req)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
                          >
                            <span>Review Request</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2.5">
                            <span className="text-xs text-neutral-400 dark:text-neutral-500 font-mono tabular-nums hidden sm:inline">
                              {req.reviewedAt
                                ? formatDisplayDate(req.reviewedAt)
                                : 'Finalized'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openReviewModal(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Decision Modal */}
      {reviewingReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-leave-title"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between shrink-0">
              <div>
                <h2
                  id="review-leave-title"
                  className="text-lg font-bold text-[#000000] dark:text-white"
                >
                  {reviewingReq.status === 'Pending'
                    ? 'Review Leave Request'
                    : 'Update Leave Decision'}
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {reviewingEmployee?.name} ({reviewingEmployee?.employeeCode}) ·{' '}
                  {reviewingReq.leaveType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingReq(null)}
                aria-label="Close modal"
                className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmDecision}
              className="p-6 space-y-5 overflow-y-auto"
            >
              {reviewError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
                >
                  {reviewError}
                </div>
              )}
              {/* Request Summary */}
              <div className="grid grid-cols-3 gap-4 pb-4 border-b border-neutral-100 dark:border-[#1E1E1E] text-xs">
                <div>
                  <p className="text-neutral-500 dark:text-neutral-400">Dates</p>
                  <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                    {formatDisplayDate(reviewingReq.startDate)}
                    {reviewingReq.endDate !== reviewingReq.startDate
                      ? ` – ${formatDisplayDate(reviewingReq.endDate)}`
                      : ''}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500 dark:text-neutral-400">
                    Synced Days
                  </p>
                  <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                    {effectiveLeaveDays}{' '}
                    {effectiveLeaveDays === 1 ? 'day' : 'days'}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500 dark:text-neutral-400">
                    Daily Salary Rate
                  </p>
                  <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                    {formatCurrencyExact(reviewingDailyRate)}/day
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                  Employee Reason
                </p>
                <p className="text-sm text-[#000000] dark:text-neutral-200">
                  {reviewingReq.reason}
                </p>
              </div>

              {(spansMultipleMonths || reviewingExistingMatches > 0) && (
                <div className="px-3.5 py-2.5 text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg space-y-1">
                  {spansMultipleMonths && (
                    <p>
                      Cross-month leave range: each day will be allocated to its
                      respective payroll month automatically.
                    </p>
                  )}
                  {reviewingExistingMatches > 0 && (
                    <p>
                      {reviewingExistingMatches} existing attendance{' '}
                      {reviewingExistingMatches === 1 ? 'record' : 'records'} in
                      this range will synchronize with your decision.
                    </p>
                  )}
                </div>
              )}

              {/* Explicit Decision Selector */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Select Approval Classification
                </p>

                <button
                  type="button"
                  onClick={() => setDecision('Approved - Paid')}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                    decision === 'Approved - Paid'
                      ? 'border-[#0023BC] dark:border-[#B8F00F] bg-[#B8F00F]/15 dark:bg-[#B8F00F]/10'
                      : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                  }`}
                >
                  <CalendarCheck className="w-4 h-4 text-emerald-700 dark:text-[#B8F00F] mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#000000] dark:text-white">
                        Approve as Paid Leave
                      </span>
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] tabular-nums">
                        0.00 deduction
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Attendance dates marked as Paid Leave with no salary
                      deduction.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setDecision('Approved - Unpaid')}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                    decision === 'Approved - Unpaid'
                      ? 'border-[#0023BC] bg-[#0023BC]/5 dark:bg-[#0023BC]/20'
                      : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                  }`}
                >
                  <CalendarX className="w-4 h-4 text-[#0023BC] dark:text-[#6B8CFF] mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#000000] dark:text-white">
                        Approve as Unpaid Leave
                      </span>
                      <span className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                        -{formatCurrencyExact(reviewingDailyRate * effectiveLeaveDays)}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Attendance dates marked as Unpaid Leave and deducted at{' '}
                      {formatCurrencyExact(reviewingDailyRate)}/day.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setDecision('Rejected')}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                    decision === 'Rejected'
                      ? 'border-rose-600 bg-rose-50/50 dark:bg-rose-950/30'
                      : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                  }`}
                >
                  <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#000000] dark:text-white">
                        Reject Leave Request
                      </span>
                      <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        No attendance impact
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Request is declined with no attendance log or payroll
                      impact.
                    </p>
                  </div>
                </button>
              </div>

              <div>
                <label
                  htmlFor="admin-leave-remarks"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Admin Remarks (optional)
                </label>
                <textarea
                  id="admin-leave-remarks"
                  rows={2}
                  value={reviewerNote}
                  onChange={(e) => setReviewerNote(e.target.value)}
                  placeholder="Optional note visible to the employee..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] resize-none"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
                <button
                  type="button"
                  onClick={() => setReviewingReq(null)}
                  className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isSubmittingReview ? 'Saving...' : 'Confirm Decision'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      ) : (
        <>
          {/* 4-Column Half-Day Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Pending Review
              </p>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1.5">
                {halfDayCounts.pending}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Approved (Paid)
              </p>
              <p className="text-2xl font-bold text-emerald-700 dark:text-[#B8F00F] tabular-nums mt-1.5">
                {halfDayCounts.approvedPaid}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Approved (Unpaid)
              </p>
              <p className="text-2xl font-bold text-[#0023BC] dark:text-[#6B8CFF] tabular-nums mt-1.5">
                {halfDayCounts.approvedUnpaid}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Rejected
              </p>
              <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1.5">
                {halfDayCounts.rejected}
              </p>
            </div>
          </div>

          {/* Half-Day Filter Tabs */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter half-day requests"
              className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg"
            >
              {(
                [
                  { id: 'Pending', label: `Pending (${halfDayCounts.pending})` },
                  {
                    id: 'Approved',
                    label: `Approved (${halfDayCounts.approved})`,
                  },
                  {
                    id: 'Rejected',
                    label: `Rejected (${halfDayCounts.rejected})`,
                  },
                  { id: 'All', label: `All (${halfDayRequests.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#0023BC] text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Half-Day Requests Table */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
            {filteredHalfDayRequests.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-sm font-semibold text-[#000000] dark:text-white">
                  No {activeTab.toLowerCase()} half-day requests
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Switch tabs above to inspect other half-day requests.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-6">Employee</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Time Range &amp; Duration</th>
                      <th className="py-3 px-4">Reason &amp; Remarks</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                    {filteredHalfDayRequests.map((req) => {
                      const emp = employeeMap.get(req.employeeId);
                      const hours = computeHoursWorked(
                        req.startTime,
                        req.endTime
                      );
                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                        >
                          <td className="py-3.5 px-6">
                            <div className="font-medium text-[#000000] dark:text-white">
                              {emp?.name ?? 'Unknown'}
                            </div>
                            <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                              {emp?.employeeCode ?? '—'} ·{' '}
                              {emp?.designation ?? '—'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                            {formatDisplayDate(req.requestDate)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                            <div className="font-medium text-[#000000] dark:text-white">
                              {formatTime12(req.startTime)} –{' '}
                              {formatTime12(req.endTime)}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                              {formatHoursDuration(hours)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-400 max-w-xs">
                            <p className="line-clamp-2">{req.reason}</p>
                            {req.adminNote && (
                              <p className="text-neutral-400 dark:text-neutral-500 mt-0.5">
                                Admin note: {req.adminNote}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <LeaveStatusLabel status={req.status} />
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            {req.status === 'Pending' ? (
                              <button
                                type="button"
                                onClick={() => openHalfDayReviewModal(req)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
                              >
                                <span>Review Request</span>
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-2.5">
                                <span className="text-xs text-neutral-400 dark:text-neutral-500 font-mono tabular-nums hidden sm:inline">
                                  {req.reviewedAt
                                    ? formatDisplayDate(req.reviewedAt)
                                    : 'Finalized'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openHalfDayReviewModal(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Review Half-Day Modal */}
          {reviewingHalfDay && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
              role="dialog"
              aria-modal="true"
              aria-labelledby="review-halfday-title"
            >
              <div className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
                <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between shrink-0">
                  <div>
                    <h2
                      id="review-halfday-title"
                      className="text-lg font-bold text-[#000000] dark:text-white"
                    >
                      {reviewingHalfDay.status === 'Pending'
                        ? 'Review Half-Day Request'
                        : 'Update Half-Day Decision'}
                    </h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {reviewingHalfDayEmployee?.name} (
                      {reviewingHalfDayEmployee?.employeeCode}) · Half Day
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewingHalfDay(null)}
                    aria-label="Close modal"
                    className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleConfirmHalfDayDecision}
                  className="p-6 space-y-5 overflow-y-auto"
                >
                  {halfDayError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
                    >
                      {halfDayError}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-4 pb-4 border-b border-neutral-100 dark:border-[#1E1E1E] text-xs">
                    <div>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        Date
                      </p>
                      <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                        {formatDisplayDate(reviewingHalfDay.requestDate)}
                      </p>
                    </div>
                    <div>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        Time Window
                      </p>
                      <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                        {formatTime12(reviewingHalfDay.startTime)} –{' '}
                        {formatTime12(reviewingHalfDay.endTime)}
                      </p>
                    </div>
                    <div>
                      <p className="text-neutral-500 dark:text-neutral-400">
                        Duration
                      </p>
                      <p className="font-mono font-medium text-[#000000] dark:text-white tabular-nums mt-0.5">
                        {formatHoursDuration(
                          computeHoursWorked(
                            reviewingHalfDay.startTime,
                            reviewingHalfDay.endTime
                          )
                        )}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                      Employee Reason
                    </p>
                    <p className="text-sm text-[#000000] dark:text-neutral-200">
                      {reviewingHalfDay.reason}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Select Approval Decision
                    </p>

                    <button
                      type="button"
                      onClick={() => setHalfDayDecision('approve_paid')}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                        halfDayDecision === 'approve_paid'
                          ? 'border-[#0023BC] dark:border-[#B8F00F] bg-[#B8F00F]/15 dark:bg-[#B8F00F]/10'
                          : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                      }`}
                    >
                      <CalendarCheck className="w-4 h-4 text-emerald-700 dark:text-[#B8F00F] mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#000000] dark:text-white">
                            Approve (Paid Half Day)
                          </span>
                          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] tabular-nums">
                            0.00 deduction
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Logs Paid Half Day with selected time range (0 late, 0
                          overtime, no salary deduction).
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHalfDayDecision('approve_unpaid')}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                        halfDayDecision === 'approve_unpaid'
                          ? 'border-[#0023BC] bg-[#0023BC]/5 dark:bg-[#0023BC]/20'
                          : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                      }`}
                    >
                      <CalendarCheck className="w-4 h-4 text-[#0023BC] dark:text-[#6B8CFF] mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#000000] dark:text-white">
                            Approve (Unpaid Half Day)
                          </span>
                          <span className="font-mono text-xs font-semibold text-neutral-600 dark:text-neutral-300 tabular-nums">
                            0.00 deduction
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Logs Unpaid Half Day with selected time range (0
                          salary deduction, 0 late, 0 overtime).
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHalfDayDecision('reject')}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                        halfDayDecision === 'reject'
                          ? 'border-rose-600 bg-rose-50/50 dark:bg-rose-950/30'
                          : 'border-neutral-200 dark:border-[#2A2A2A] hover:bg-neutral-50 dark:hover:bg-[#141414]'
                      }`}
                    >
                      <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#000000] dark:text-white">
                            Reject Half-Day Request
                          </span>
                          <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                            No attendance impact
                          </span>
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Request is declined with no half-day log created.
                        </p>
                      </div>
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-halfday-note"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                    >
                      Admin Note (optional)
                    </label>
                    <textarea
                      id="admin-halfday-note"
                      rows={2}
                      value={halfDayNote}
                      onChange={(e) => setHalfDayNote(e.target.value)}
                      placeholder="Optional note visible to the employee..."
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] resize-none"
                    />
                  </div>

                  <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
                    <button
                      type="button"
                      onClick={() => setReviewingHalfDay(null)}
                      className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingHalfDay}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {isSubmittingHalfDay ? 'Saving...' : 'Confirm Decision'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
