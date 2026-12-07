'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Printer, RefreshCw, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ComputedPayrollSlip } from '@/lib/payrollEngine';
import PayslipDocument from '@/components/PayslipDocument';

export default function PayslipModal({
  slip,
  onClose,
}: {
  slip: ComputedPayrollSlip;
  onClose: () => void;
}) {
  const { currentUser, cyclePayslipStatus, getPayslipById } = useApp();

  // Strict RBAC guard: Payslips are exclusively accessible to Admins
  if (currentUser?.role !== 'admin') {
    return null;
  }

  // Keep status & figures live while the modal is open
  const liveSlip = getPayslipById(slip.slipId) ?? slip;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80 print:static print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
      aria-label="Salary Breakdown and Payslip"
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-xl flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none print:bg-white">
        {/* Modal Action Bar (hidden when printing) */}
        <div className="px-6 py-3.5 border-b border-neutral-200 dark:border-[#222222] flex flex-wrap items-center justify-between gap-3 bg-neutral-50 dark:bg-[#141414] print:hidden">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-bold text-[#000000] dark:text-white">
              Payslip Preview
            </span>
            <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
              {liveSlip.slipId}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void cyclePayslipStatus(liveSlip.slipId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#1E1E1E] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-100 dark:hover:bg-[#262626] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Status: {liveSlip.status}</span>
            </button>

            <Link
              href={`/payroll/${encodeURIComponent(liveSlip.slipId)}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#1E1E1E] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-100 dark:hover:bg-[#262626] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Full Page</span>
            </Link>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close payslip modal"
              className="p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Payslip Body */}
        <div className="p-6 sm:p-8 overflow-y-auto print:p-0 print:overflow-visible">
          <PayslipDocument slip={liveSlip} />
        </div>
      </div>
    </div>
  );
}
