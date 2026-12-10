'use client';

import React, { useState } from 'react';
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock,
  Clock3,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { AdminSection, EmployeeSection, ManagerSection } from '@/types';
import ThemeToggle from '@/components/ThemeToggle';

interface AdminShellProps {
  mode: 'admin';
  adminSection: AdminSection;
  setAdminSection: (s: AdminSection) => void;
  children: React.ReactNode;
}

interface EmployeeShellProps {
  mode: 'employee';
  employeeSection: EmployeeSection;
  setEmployeeSection: (s: EmployeeSection) => void;
  children: React.ReactNode;
}

interface ManagerShellProps {
  mode: 'manager';
  managerSection: ManagerSection;
  setManagerSection: (s: ManagerSection) => void;
  children: React.ReactNode;
}

type PortalShellProps =
  | AdminShellProps
  | EmployeeShellProps
  | ManagerShellProps;

const ADMIN_NAV: {
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'schedules', label: 'Work Schedules', icon: CalendarClock },
  { id: 'attendance', label: 'Attendance Log', icon: ClipboardList },
  { id: 'leaves', label: 'Leave Management', icon: CalendarCheck },
  { id: 'payroll', label: 'Payroll Management', icon: Wallet },
  { id: 'expenses', label: 'Daily Expenses', icon: Receipt },
  { id: 'settings', label: 'Security Settings', icon: Settings },
];

const MANAGER_NAV: {
  id: ManagerSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [{ id: 'expenses', label: 'Daily Expenses', icon: Receipt }];

const EMPLOYEE_NAV: {
  id: EmployeeSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'history', label: 'My Attendance', icon: Clock },
  { id: 'leave', label: 'My Leave Requests', icon: CalendarDays },
  { id: 'half-days', label: 'Half Day Requests', icon: Clock3 },
];

export default function PortalShell(props: PortalShellProps) {
  const {
    currentUser,
    activeEmployee,
    adminEmail,
    leaveRequests,
    halfDayRequests,
    logout,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Strict RBAC guard: never render a shell that does not match the authenticated role
  if (!currentUser || currentUser.role !== props.mode) {
    return null;
  }

  const isAdmin = props.mode === 'admin';
  const isManager = props.mode === 'manager';
  const adminPendingLeavesTotal =
    leaveRequests.filter((r) => r.status === 'Pending').length +
    halfDayRequests.filter((r) => r.status === 'Pending').length;
  const employeePendingHalfDays = halfDayRequests.filter(
    (r) => r.status === 'Pending'
  ).length;

  const currentTitle =
    props.mode === 'admin'
      ? ADMIN_NAV.find((n) => n.id === props.adminSection)?.label ?? 'Overview'
      : props.mode === 'manager'
        ? MANAGER_NAV.find((n) => n.id === props.managerSection)?.label ??
          'Daily Expenses'
        : EMPLOYEE_NAV.find((n) => n.id === props.employeeSection)?.label ??
          'Dashboard';

  const managerInitials =
    currentUser.role === 'manager'
      ? currentUser.name
          .split(' ')
          .map((p) => p[0])
          .join('')
          .slice(0, 2)
          .toUpperCase() || 'MG'
      : 'MG';

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div>
        {/* Brand */}
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-neutral-200 dark:border-[#222222]">
          <span
            className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[#B8F00F] ring-2 ring-[#0023BC] shrink-0"
            aria-hidden="true"
          />
          <span className="text-lg font-bold tracking-tight text-[#000000] dark:text-white whitespace-nowrap">
            Identity
          </span>
        </div>

        {/* Navigation Links (Strictly isolated per role) */}
        <div className="px-3 py-5">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 mb-2">
            {isAdmin
              ? 'Admin Console'
              : isManager
                ? 'Expense Console'
                : 'Self-Service'}
          </p>
          <nav className="space-y-1">
            {props.mode === 'admin'
              ? ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = props.adminSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        props.setAdminSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0023BC] text-white font-semibold'
                          : 'text-neutral-600 dark:text-neutral-400 font-medium hover:bg-neutral-100 dark:hover:bg-[#141414] hover:text-[#000000] dark:hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#B8F00F]' : ''
                        }`}
                      />
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.id === 'leaves' && adminPendingLeavesTotal > 0 && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {adminPendingLeavesTotal}
                        </span>
                      )}
                    </button>
                  );
                })
              : props.mode === 'manager'
                ? MANAGER_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = props.managerSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          props.setManagerSection(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#0023BC] text-white font-semibold'
                            : 'text-neutral-600 dark:text-neutral-400 font-medium hover:bg-neutral-100 dark:hover:bg-[#141414] hover:text-[#000000] dark:hover:text-white'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#B8F00F]' : ''
                          }`}
                        />
                        <span className="flex-1 text-left">{item.label}</span>
                      </button>
                    );
                  })
                : EMPLOYEE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = props.employeeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        props.setEmployeeSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0023BC] text-white font-semibold'
                          : 'text-neutral-600 dark:text-neutral-400 font-medium hover:bg-neutral-100 dark:hover:bg-[#141414] hover:text-[#000000] dark:hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#B8F00F]' : ''
                        }`}
                      />
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.id === 'half-days' &&
                        employeePendingHalfDays > 0 && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {employeePendingHalfDays}
                          </span>
                        )}
                    </button>
                  );
                })}
          </nav>
        </div>
      </div>

      {/* Bottom Account & Logout */}
      <div className="p-4 border-t border-neutral-200 dark:border-[#222222] space-y-3">
        <div className="flex items-center gap-3 px-1">
          {!isAdmin && !isManager && activeEmployee?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activeEmployee.avatarUrl}
              alt={activeEmployee.name}
              className="w-8 h-8 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-[#2A2A2A]"
            />
          ) : (
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                isAdmin
                  ? 'bg-[#0023BC] text-white'
                  : isManager
                    ? 'bg-[#000000] dark:bg-[#B8F00F] text-white dark:text-[#000000]'
                    : activeEmployee?.avatarColor || 'bg-[#000000] text-white'
              }`}
            >
              {isAdmin
                ? 'AD'
                : isManager
                  ? managerInitials
                  : activeEmployee?.name
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-sm font-semibold text-[#000000] dark:text-white truncate">
                {isAdmin
                  ? 'HR Administrator'
                  : isManager
                    ? currentUser.name
                    : activeEmployee?.name}
              </p>
              {isManager && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#B8F00F]/20 text-[#000000] dark:text-[#B8F00F] shrink-0">
                  Office Manager
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {isAdmin
                ? adminEmail
                : isManager
                  ? currentUser.email
                  : activeEmployee?.designation}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-neutral-100 dark:border-[#1E1E1E] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] text-[#000000] dark:text-white flex print:bg-white print:block transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-[#0A0A0A] border-r border-neutral-200 dark:border-[#222222] sticky top-0 h-screen print:hidden">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-black/50 dark:bg-black/80"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0A0A0A] h-full border-r border-neutral-200 dark:border-[#222222] z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar (Zero role switcher or cross-portal links) */}
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-[#0A0A0A] border-b border-neutral-200 dark:border-[#222222] px-4 sm:px-8 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-neutral-600 dark:text-neutral-300 hover:text-[#000000] dark:hover:text-white rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-[#0023BC] dark:text-[#B8F00F] whitespace-nowrap hidden sm:inline">
                Identity
              </span>
              <span
                aria-hidden="true"
                className="text-neutral-300 dark:text-neutral-700 hidden sm:inline"
              >
                /
              </span>
              {(isAdmin || isManager) && (
                <>
                  <span className="text-neutral-500 dark:text-neutral-400 whitespace-nowrap hidden md:inline">
                    {isAdmin ? 'Admin Console' : 'Expense Console'}
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-neutral-300 dark:text-neutral-700 hidden md:inline"
                  >
                    /
                  </span>
                </>
              )}
              <span className="font-bold text-[#000000] dark:text-white truncate">
                {currentTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-8 py-8 print:max-w-none print:p-0">
          {props.children}
        </main>
      </div>
    </div>
  );
}
