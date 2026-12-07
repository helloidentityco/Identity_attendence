'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/context/AppContext';

/**
 * Strict Admin-only route guard for direct salary/payroll/payslip URL attempts.
 * - Unauthenticated users -> redirected to login with auth notice
 * - Employees -> blocked and redirected back to their Employee Dashboard
 * - Admins -> routed cleanly to /admin/payroll
 */
export default function PayrollRouteGuard() {
  const { isHydrated, currentUser } = useApp();
  const router = useRouter();

  useEffect(() => {
    if (!isHydrated) return;

    if (!currentUser) {
      router.replace('/?auth=required');
      return;
    }

    if (currentUser.role === 'admin') {
      router.replace('/admin/payroll');
      return;
    }

    router.replace('/?access=payroll-denied');
  }, [isHydrated, currentUser, router]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center">
      <div className="w-full max-w-md px-6 space-y-3">
        <div className="h-5 w-40 bg-neutral-200 dark:bg-neutral-800 rounded animate-pulse" />
        <div className="h-24 w-full bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl animate-pulse" />
      </div>
    </div>
  );
}
