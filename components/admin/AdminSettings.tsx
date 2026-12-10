'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { formatDisplayDate } from '@/lib/timeUtils';
import ManagerAccountsCard from '@/components/admin/ManagerAccountsCard';

export default function AdminSettings() {
  const {
    currentUser,
    adminEmail,
    adminCredentialUpdatedAt,
    updateAdminPassword,
  } = useApp();

  const [emailInput, setEmailInput] = useState(adminEmail);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Strict component-level RBAC guard
  if (currentUser?.role !== 'admin') {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentPassword) {
      setErrorMsg('Please enter your current administrator password.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateAdminPassword(
        currentPassword,
        newPassword,
        emailInput.trim() || undefined
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Failed to update administrator credentials.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(
        'Administrator credentials updated in Neon PostgreSQL. Use your new password on your next sign-in.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
          Security Settings
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Manage administrator sign-in credentials, password rotation, and
          role-based access controls.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Password & Credential Form */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-[#1E1E1E]">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F] shrink-0" />
              <div>
                <h2 className="text-base font-bold text-[#000000] dark:text-white">
                  Update Administrator Password
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Passwords are hashed with bcrypt on the server and persisted
                  in PostgreSQL.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-settings-email"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Administrator Email
              </label>
              <input
                id="admin-settings-email"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                disabled={isSaving}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
            </div>

            <div>
              <label
                htmlFor="admin-current-password"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                Current Password
              </label>
              <div className="relative">
                <input
                  id="admin-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                  disabled={isSaving}
                  className="w-full pl-3.5 pr-10 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={
                    showCurrent
                      ? 'Hide current password'
                      : 'Show current password'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                >
                  {showCurrent ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="admin-new-password"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="admin-new-password"
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    disabled={isSaving}
                    className="w-full pl-3.5 pr-10 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={
                      showNew ? 'Hide new password' : 'Show new password'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                  >
                    {showNew ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Confirm New Password
                </label>
                <input
                  id="admin-confirm-password"
                  type={showNew ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  disabled={isSaving}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSaving ? 'Saving...' : 'Save Security Credentials'}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Access Summary */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Access Isolation Policy
            </h2>
            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-100 dark:border-[#1E1E1E]">
                <dt className="text-neutral-500 dark:text-neutral-400">
                  Signed-in Administrator
                </dt>
                <dd className="font-mono font-medium text-[#000000] dark:text-white truncate">
                  {adminEmail}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-100 dark:border-[#1E1E1E]">
                <dt className="text-neutral-500 dark:text-neutral-400">
                  Last Password Update
                </dt>
                <dd className="font-mono text-neutral-700 dark:text-neutral-300 tabular-nums">
                  {adminCredentialUpdatedAt
                    ? formatDisplayDate(adminCredentialUpdatedAt)
                    : 'Active'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-neutral-500 dark:text-neutral-400">
                  Employee Isolation
                </dt>
                <dd className="font-semibold text-emerald-700 dark:text-[#B8F00F]">
                  Server-Enforced RBAC
                </dd>
              </div>
            </dl>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Employee sessions only receive their own attendance and leave
              records from the server. All salary, payroll, payslip, and Admin
              endpoints return 403 Forbidden for non-admin sessions.
            </p>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
              <h2 className="text-base font-bold text-[#000000] dark:text-white">
                Persistence &amp; Session Security
              </h2>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              All employees, attendance logs (Asia/Karachi), leave approvals,
              and payroll snapshots are persisted directly in PostgreSQL and
              authenticated using signed HttpOnly JWT session cookies.
            </p>
          </div>
        </section>
      </div>

      {/* Office Manager Accounts (Daily Expense Access Only) */}
      <ManagerAccountsCard />
    </div>
  );
}
