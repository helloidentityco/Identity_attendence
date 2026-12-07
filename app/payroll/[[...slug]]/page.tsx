'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Printer, RefreshCw } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import PayslipDocument from '@/components/PayslipDocument';

/**
 * Admin-only /payroll and /payroll/[slipId] route handler:
 * - Unauthenticated users -> redirected to login
 * - Employees -> strictly blocked and redirected back to Employee Dashboard
 * - Admins at /payroll -> redirected to /admin/payroll
 * - Admins at /payroll/[slipId] -> full-page printable payslip view
 */
export default function PayrollRoutePage() {
  const { isHydrated, currentUser, getPayslipById, cyclePayslipStatus } =
    useApp();
  const router = useRouter();
  const params = useParams<{ slug?: string[] }>();

  const rawSlipId = params?.slug?.[0]
    ? decodeURIComponent(params.slug[0])
    : null;

  useEffect(() => {
    if (!isHydrated) return;

    if (!currentUser) {
      router.replace('/?auth=required');
      return;
    }

    if (currentUser.role !== 'admin') {
      router.replace('/?access=payroll-denied');
      return;
    }

    if (!rawSlipId) {
      router.replace('/admin/payroll');
    }
  }, [isHydrated, currentUser, rawSlipId, router]);

  if (!isHydrated || currentUser?.role !== 'admin' || !rawSlipId) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center">
        <div className="w-full max-w-md px-6 space-y-3">
          <div className="h-5 w-40 bg-neutral-200 dark:bg-neutral-800 rounded animate-pulse" />
          <div className="h-24 w-full bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  const slip = getPayslipById(rawSlipId);

  if (!slip) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-[#000000] dark:text-white">
            Payslip Not Found
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            No payroll statement matched identifier{' '}
            <span className="font-mono font-semibold">{rawSlipId}</span>.
          </p>
          <Link
            href="/admin/payroll"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Payroll Management</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] print:bg-white py-6 px-4 sm:px-6 print:p-0">
      <div className="max-w-4xl mx-auto space-y-4 print:max-w-none print:space-y-0">
        {/* Top Action Bar (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl px-4 py-3 print:hidden">
          <Link
            href="/admin/payroll"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:text-[#0023BC] dark:hover:text-[#B8F00F] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Payroll Management</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => cyclePayslipStatus(slip.slipId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Status: {slip.status}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {/* Printable Payslip Card */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 sm:p-8 print:border-0 print:rounded-none print:p-0 print:bg-white">
          <PayslipDocument slip={slip} />
        </div>
      </div>
    </div>
  );
}
