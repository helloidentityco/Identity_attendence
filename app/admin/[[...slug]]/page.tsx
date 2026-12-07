'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { useApp } from '@/context/AppContext';
import { AdminSection } from '@/types';
import PortalShell from '@/components/PortalShell';
import AdminOverview from '@/components/admin/AdminOverview';
import EmployeeDirectory from '@/components/admin/EmployeeDirectory';
import WorkSchedules from '@/components/admin/WorkSchedules';
import AdminAttendanceLog from '@/components/admin/AdminAttendanceLog';
import LeaveManagement from '@/components/admin/LeaveManagement';
import PayrollManagement from '@/components/admin/PayrollManagement';
import AdminSettings from '@/components/admin/AdminSettings';

const VALID_ADMIN_SECTIONS = new Set<AdminSection>([
  'overview',
  'employees',
  'schedules',
  'attendance',
  'leaves',
  'payroll',
  'settings',
]);

export default function AdminRouteGuardPage() {
  const { isHydrated, currentUser } = useApp();
  const router = useRouter();
  const params = useParams<{ slug?: string[] }>();

  const slugHead = params?.slug?.[0]?.toLowerCase() ?? 'overview';
  const initialSection: AdminSection = VALID_ADMIN_SECTIONS.has(
    slugHead as AdminSection
  )
    ? (slugHead as AdminSection)
    : 'overview';

  const [adminSection, setAdminSection] =
    useState<AdminSection>(initialSection);

  useEffect(() => {
    if (!isHydrated) return;

    if (!currentUser) {
      router.replace('/?auth=required');
      return;
    }

    if (currentUser.role !== 'admin') {
      router.replace(
        slugHead === 'payroll' ? '/?access=payroll-denied' : '/?access=denied'
      );
    }
  }, [isHydrated, currentUser, router, slugHead]);

  if (!isHydrated || currentUser?.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center">
        <div className="w-full max-w-md px-6 space-y-3">
          <div className="h-5 w-40 bg-neutral-200 dark:bg-neutral-800 rounded animate-pulse" />
          <div className="h-24 w-full bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <PortalShell
      mode="admin"
      adminSection={adminSection}
      setAdminSection={setAdminSection}
    >
      <motion.div
        key={`admin-route-${adminSection}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        {adminSection === 'overview' && (
          <AdminOverview onNavigate={setAdminSection} />
        )}
        {adminSection === 'employees' && <EmployeeDirectory />}
        {adminSection === 'schedules' && <WorkSchedules />}
        {adminSection === 'attendance' && <AdminAttendanceLog />}
        {adminSection === 'leaves' && <LeaveManagement />}
        {adminSection === 'payroll' && <PayrollManagement />}
        {adminSection === 'settings' && <AdminSettings />}
      </motion.div>
    </PortalShell>
  );
}
