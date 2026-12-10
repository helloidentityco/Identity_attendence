'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Briefcase,
  Clock,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import ThemeToggle from '@/components/ThemeToggle';

type LoginTab = 'employee' | 'manager' | 'admin';

export default function LoginScreen({
  accessNotice,
  onClearNotice,
}: {
  accessNotice?: string;
  onClearNotice?: () => void;
}) {
  const { activeStaffCount, loginAsAdmin, loginAsEmployee, loginManager } =
    useApp();

  const [activeTab, setActiveTab] = useState<LoginTab>('employee');

  const [empEmail, setEmpEmail] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [showEmpPassword, setShowEmpPassword] = useState(false);
  const [employeeError, setEmployeeError] = useState('');

  const [mgrEmail, setMgrEmail] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [showMgrPassword, setShowMgrPassword] = useState(false);
  const [managerError, setManagerError] = useState('');

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminError, setAdminError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setEmployeeError('');
    onClearNotice?.();
    setIsSubmitting(true);
    try {
      const res = await loginAsEmployee(empEmail, empPassword);
      if (!res.ok) {
        setEmployeeError(res.error ?? 'Invalid employee email or password.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManagerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setManagerError('');
    onClearNotice?.();
    setIsSubmitting(true);
    try {
      const res = await loginManager(mgrEmail, mgrPassword);
      if (!res.ok) {
        setManagerError(res.error ?? 'Invalid manager email or password.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setAdminError('');
    onClearNotice?.();
    setIsSubmitting(true);
    try {
      const res = await loginAsAdmin(adminEmail, adminPassword);
      if (!res.ok) {
        setAdminError(
          res.error ?? 'Invalid administrator email/username or password.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] text-[#000000] dark:text-white flex flex-col justify-between transition-colors">
      <header className="w-full border-b border-neutral-200 dark:border-[#222222] bg-white dark:bg-[#0A0A0A]">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[#B8F00F] ring-2 ring-[#0023BC]"
              aria-hidden="true"
            />
            <span className="text-xl font-bold tracking-[-0.025em] text-[#000000] dark:text-white whitespace-nowrap shrink-0">
              Identity
            </span>
          </div>
          <div className="hidden md:flex items-center gap-6 text-sm font-normal text-neutral-600 dark:text-neutral-400">
            <span className="whitespace-nowrap shrink-0">Attendance</span>
            <span
              aria-hidden="true"
              className="text-neutral-300 dark:text-neutral-700"
            >
              ·
            </span>
            <span className="whitespace-nowrap shrink-0">Work Schedules</span>
            <span
              aria-hidden="true"
              className="text-neutral-300 dark:text-neutral-700"
            >
              ·
            </span>
            <span className="whitespace-nowrap shrink-0">Payroll &amp; Leave</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
        >
          {/* Left Executive Context Column */}
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="inline-block px-2.5 py-1 rounded-md text-xs font-bold tracking-wide uppercase bg-[#B8F00F] text-[#000000] mb-4">
                Workforce Operations Console
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#000000] dark:text-white leading-[1.15] mb-4">
                Attendance, shift schedules, and payroll clarity in one place.
              </h1>
              <p className="text-base font-normal text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-lg">
                Sign in with your unique Identity employee email and password
                for personal check-ins, attendance history, and leave
                tracking—or use your separate Administrator credentials for
                directory and payroll controls.
              </p>
            </div>

            <div className="mt-10 pt-8 border-t border-neutral-200 dark:border-[#222222] grid grid-cols-3 gap-6">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                  <Users className="w-3.5 h-3.5 text-[#0023BC] dark:text-[#B8F00F]" />
                  <span>Active Staff</span>
                </div>
                <p className="text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
                  {activeStaffCount}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Verified accounts
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                  <Clock className="w-3.5 h-3.5 text-[#0023BC] dark:text-[#B8F00F]" />
                  <span>Timezone</span>
                </div>
                <p className="text-2xl font-bold text-[#000000] dark:text-white tabular-nums">
                  PKT
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Asia/Karachi
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
                  <Lock className="w-3.5 h-3.5 text-[#0023BC] dark:text-[#B8F00F]" />
                  <span>Access Control</span>
                </div>
                <p className="text-2xl font-bold text-[#000000] dark:text-white">
                  RBAC
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  HttpOnly JWT
                </p>
              </div>
            </div>
          </div>

          {/* Right Authentication Card */}
          <div className="lg:col-span-6 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-8 flex flex-col justify-between">
            <div>
              {accessNotice && (
                <div
                  role="alert"
                  className="mb-5 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{accessNotice}</span>
                </div>
              )}

              <div>
                <h2 className="text-xl font-bold text-[#000000] dark:text-white">
                  Sign In to Identity
                </h2>
                <p className="text-xs font-normal text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Enter your account email and password to access your portal.
                </p>
              </div>

              {/* Segmented Portal Mode Switch */}
              <div
                role="tablist"
                aria-label="Login portal type"
                className="mt-5 grid grid-cols-3 gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'employee'}
                  onClick={() => {
                    setActiveTab('employee');
                    setManagerError('');
                    setAdminError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeTab === 'employee'
                      ? 'bg-[#B8F00F] text-[#000000]'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Employee Login</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'manager'}
                  onClick={() => {
                    setActiveTab('manager');
                    setEmployeeError('');
                    setAdminError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeTab === 'manager'
                      ? 'bg-[#000000] dark:bg-white text-white dark:text-[#000000]'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5 shrink-0" />
                  <span>Manager Login</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'admin'}
                  onClick={() => {
                    setActiveTab('admin');
                    setEmployeeError('');
                    setManagerError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeTab === 'admin'
                      ? 'bg-[#0023BC] text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin Login</span>
                </button>
              </div>

              {activeTab === 'employee' ? (
                <form
                  onSubmit={handleEmployeeSubmit}
                  className="mt-6 space-y-4"
                >
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Sign in with your assigned employee email and password to
                    access your personal attendance and leave portal.
                  </p>

                  {employeeError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{employeeError}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="employee-login-email"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Employee Email
                    </label>
                    <input
                      id="employee-login-email"
                      type="email"
                      value={empEmail}
                      onChange={(e) => setEmpEmail(e.target.value)}
                      placeholder="name@identity.co"
                      autoComplete="username"
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="employee-login-password"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="employee-login-password"
                        type={showEmpPassword ? 'text' : 'password'}
                        value={empPassword}
                        onChange={(e) => setEmpPassword(e.target.value)}
                        placeholder="Enter your employee password"
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEmpPassword((prev) => !prev)}
                        aria-label={
                          showEmpPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                      >
                        {showEmpPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#000000] bg-[#B8F00F] rounded-lg hover:bg-[#A7DB0D] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0023BC] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A0A0A]"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {isSubmitting
                        ? 'Signing In...'
                        : 'Sign In to Employee Portal'}
                    </span>
                  </button>
                </form>
              ) : activeTab === 'manager' ? (
                <form
                  onSubmit={handleManagerSubmit}
                  className="mt-6 space-y-4"
                >
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Sign in with your Office Manager account to manage daily
                    office expenses and budget recharges.
                  </p>

                  {managerError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{managerError}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="manager-login-email"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Manager Email
                    </label>
                    <input
                      id="manager-login-email"
                      type="email"
                      value={mgrEmail}
                      onChange={(e) => setMgrEmail(e.target.value)}
                      placeholder="manager@identity.com"
                      autoComplete="username"
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="manager-login-password"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="manager-login-password"
                        type={showMgrPassword ? 'text' : 'password'}
                        value={mgrPassword}
                        onChange={(e) => setMgrPassword(e.target.value)}
                        placeholder="Enter manager password"
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMgrPassword((prev) => !prev)}
                        aria-label={
                          showMgrPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                      >
                        {showMgrPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#000000] dark:bg-white dark:text-[#000000] rounded-lg hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0023BC] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A0A0A]"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {isSubmitting ? 'Signing In...' : 'Sign In as Manager'}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminSubmit} className="mt-6 space-y-4">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Administrator credentials are required to manage the
                    employee directory, shift schedules, leaves, and payroll.
                  </p>

                  {adminError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{adminError}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="admin-login-email"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Admin Email or Username
                    </label>
                    <input
                      id="admin-login-email"
                      type="text"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@identity.com"
                      autoComplete="username"
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-login-password"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="admin-login-password"
                        type={showAdminPassword ? 'text' : 'password'}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Enter administrator password"
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((prev) => !prev)}
                        aria-label={
                          showAdminPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                      >
                        {showAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0023BC] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A0A0A]"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {isSubmitting
                        ? 'Signing In...'
                        : 'Sign In as Administrator'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </motion.div>
      </main>

      <footer className="py-4 px-6 border-t border-neutral-200 dark:border-[#222222] bg-white dark:bg-[#0A0A0A]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="font-medium text-[#000000] dark:text-neutral-200">
            Identity · Attendance, Leave &amp; Payroll
          </span>
          <span>Secured with PostgreSQL &amp; HttpOnly JWT sessions</span>
        </div>
      </footer>
    </div>
  );
}
