'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldAlert, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { AdminSection, EmployeeSection } from '@/types';
import LoginScreen from '@/components/LoginScreen';
import PortalShell from '@/components/PortalShell';
import AdminOverview from '@/components/admin/AdminOverview';
import EmployeeDirectory from '@/components/admin/EmployeeDirectory';
import WorkSchedules from '@/components/admin/WorkSchedules';
import AdminAttendanceLog from '@/components/admin/AdminAttendanceLog';
import LeaveManagement from '@/components/admin/LeaveManagement';
import PayrollManagement from '@/components/admin/PayrollManagement';
import AdminSettings from '@/components/admin/AdminSettings';
import DailyExpenses from '@/components/expenses/DailyExpenses';
import EmployeeDashboard from '@/components/employee/EmployeeDashboard';
import MyAttendanceHistory from '@/components/employee/MyAttendanceHistory';
import MyLeaveRequests from '@/components/employee/MyLeaveRequests';
import MyHalfDayRequests from '@/components/employee/MyHalfDayRequests';

const VALID_EMPLOYEE_SECTIONS = new Set<EmployeeSection>([
  'dashboard',
  'history',
  'leave',
  'half-days',
]);

const RESTRICTED_EMPLOYEE_KEYWORDS = ['salary', 'payroll', 'payslip', 'admin'];

function AdminWorkspace({
  initialSection = 'overview',
}: {
  initialSection?: AdminSection;
}) {
  const { currentUser } = useApp();
  const [adminSection, setAdminSection] =
    useState<AdminSection>(initialSection);

  // Strict authorization guard: Admin views never render unless verified admin
  if (currentUser?.role !== 'admin') {
    return null;
  }

  return (
    <PortalShell
      mode="admin"
      adminSection={adminSection}
      setAdminSection={setAdminSection}
    >
      <motion.div
        key={`admin-${adminSection}`}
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
        {adminSection === 'expenses' && <DailyExpenses />}
        {adminSection === 'settings' && <AdminSettings />}
      </motion.div>
    </PortalShell>
  );
}

function ManagerWorkspace() {
  const { currentUser } = useApp();

  // Strict authorization guard: Manager views never render unless verified manager
  if (currentUser?.role !== 'manager') {
    return null;
  }

  return (
    <PortalShell
      mode="manager"
      managerSection="expenses"
      setManagerSection={() => {}}
    >
      <motion.div
        key="manager-expenses"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        <DailyExpenses />
      </motion.div>
    </PortalShell>
  );
}

function EmployeeWorkspace({
  accessNotice,
  onDismissNotice,
  onRestrictedAttempt,
}: {
  accessNotice: string;
  onDismissNotice: () => void;
  onRestrictedAttempt: (msg: string) => void;
}) {
  const { currentUser } = useApp();
  const [employeeSection, setEmployeeSection] =
    useState<EmployeeSection>('dashboard');

  if (currentUser?.role !== 'employee') {
    return null;
  }

  // View guard: only permit approved non-payroll employee sections; redirect anything else to dashboard
  const handleSelectEmployeeSection = (nextSection: EmployeeSection) => {
    if (!VALID_EMPLOYEE_SECTIONS.has(nextSection)) {
      setEmployeeSection('dashboard');
      onRestrictedAttempt(
        'Access blocked: Salary and payroll views are restricted to Administrators.'
      );
      return;
    }
    setEmployeeSection(nextSection);
  };

  const safeSection: EmployeeSection = VALID_EMPLOYEE_SECTIONS.has(
    employeeSection
  )
    ? employeeSection
    : 'dashboard';

  return (
    <PortalShell
      mode="employee"
      employeeSection={safeSection}
      setEmployeeSection={handleSelectEmployeeSection}
    >
      {accessNotice && (
        <div
          role="alert"
          className="mb-6 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{accessNotice}</span>
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss notice"
            className="p-1 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/50"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <motion.div
        key={`emp-${safeSection}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        {safeSection === 'dashboard' && (
          <EmployeeDashboard onNavigate={handleSelectEmployeeSection} />
        )}
        {safeSection === 'history' && <MyAttendanceHistory />}
        {safeSection === 'leave' && <MyLeaveRequests />}
        {safeSection === 'half-days' && <MyHalfDayRequests />}
      </motion.div>
    </PortalShell>
  );
}

function hasRestrictedUrlToken(url: URL): {
  blocked: boolean;
  isPayroll: boolean;
} {
  const combinedSearch = url.search.toLowerCase();
  const hash = url.hash.toLowerCase();
  const isPayroll =
    combinedSearch.includes('payroll') ||
    combinedSearch.includes('salary') ||
    combinedSearch.includes('payslip') ||
    hash.includes('payroll') ||
    hash.includes('salary') ||
    hash.includes('payslip');

  const hasAdminAttempt =
    url.searchParams.has('portal') ||
    url.searchParams.has('access') ||
    url.searchParams.has('auth') ||
    url.searchParams.has('section') ||
    url.searchParams.has('view') ||
    url.searchParams.has('tab') ||
    RESTRICTED_EMPLOYEE_KEYWORDS.some((kw) => hash.includes(kw));

  return { blocked: isPayroll || hasAdminAttempt, isPayroll };
}

function readBlockedNoticeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  const params = url.searchParams;
  const hash = url.hash.toLowerCase();
  const portalParam = params.get('portal')?.toLowerCase() ?? '';
  const accessParam = params.get('access')?.toLowerCase() ?? '';
  const authParam = params.get('auth')?.toLowerCase() ?? '';
  const sectionParam = (
    params.get('section') ||
    params.get('view') ||
    params.get('tab') ||
    ''
  ).toLowerCase();

  if (
    accessParam === 'payroll-denied' ||
    sectionParam.includes('salary') ||
    sectionParam.includes('payroll') ||
    sectionParam.includes('payslip') ||
    hash.includes('salary') ||
    hash.includes('payroll') ||
    hash.includes('payslip')
  ) {
    return 'Access blocked: Salary and payroll information is restricted to Administrators.';
  }
  if (
    accessParam === 'denied' ||
    portalParam === 'admin' ||
    hash.includes('admin')
  ) {
    return 'Access blocked: Administrator credentials are required to open that route.';
  }
  if (authParam === 'required') {
    return 'Please sign in with your administrator credentials to continue.';
  }
  return '';
}

export default function HomePage() {
  const { isHydrated, currentUser } = useApp();
  const [accessNotice, setAccessNotice] = useState<string>(() =>
    readBlockedNoticeFromUrl()
  );

  // Route & URL guard: clean forbidden URL query/hash on mount and block hash/popstate attempts
  useEffect(() => {
    if (!isHydrated) return;

    const stripForbiddenParams = () => {
      const url = new URL(window.location.href);
      const check = hasRestrictedUrlToken(url);
      if (check.blocked) {
        window.history.replaceState(null, '', '/');
      }
      return check;
    };

    stripForbiddenParams();

    const handleNavigationAttempt = () => {
      const check = stripForbiddenParams();
      if (check.blocked && currentUser?.role !== 'admin') {
        setAccessNotice(
          currentUser
            ? check.isPayroll
              ? 'Access blocked: Salary and payroll information is restricted to Administrators.'
              : 'Access blocked: Administrator privileges are required for that route.'
            : 'Please sign in to continue.'
        );
      }
    };

    window.addEventListener('hashchange', handleNavigationAttempt);
    window.addEventListener('popstate', handleNavigationAttempt);
    return () => {
      window.removeEventListener('hashchange', handleNavigationAttempt);
      window.removeEventListener('popstate', handleNavigationAttempt);
    };
  }, [isHydrated, currentUser]);

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] flex items-center justify-center">
        <div className="w-full max-w-md px-6 space-y-3">
          <div className="h-5 w-40 bg-neutral-200 dark:bg-neutral-800 rounded animate-pulse" />
          <div className="h-24 w-full bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginScreen
        accessNotice={accessNotice}
        onClearNotice={() => setAccessNotice('')}
      />
    );
  }

  if (currentUser.role === 'admin') {
    return <AdminWorkspace />;
  }

  if (currentUser.role === 'manager') {
    return <ManagerWorkspace />;
  }

  return (
    <EmployeeWorkspace
      accessNotice={accessNotice}
      onDismissNotice={() => setAccessNotice('')}
      onRestrictedAttempt={setAccessNotice}
    />
  );
}
