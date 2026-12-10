'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';
import { ManagerAccount } from '@/types';
import { formatDisplayDate } from '@/lib/timeUtils';

export default function ManagerAccountsCard() {
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add / Edit Modal state
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingManager, setEditingManager] = useState<ManagerAccount | null>(
    null
  );
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [modalError, setModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadManagers = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/managers', {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as {
        managers?: ManagerAccount[];
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.error ?? 'Failed to load office managers.');
        return;
      }
      setManagers(Array.isArray(data?.managers) ? data.managers : []);
    } catch {
      setErrorMsg('Network error while loading office managers.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadManagers();
  }, [loadManagers]);

  const openAddModal = () => {
    setModalMode('add');
    setEditingManager(null);
    setNameInput('');
    setEmailInput('');
    setPasswordInput('');
    setShowPassword(false);
    setModalError('');
  };

  const openEditModal = (mgr: ManagerAccount) => {
    setModalMode('edit');
    setEditingManager(mgr);
    setNameInput(mgr.name);
    setEmailInput(mgr.email);
    setPasswordInput('');
    setShowPassword(false);
    setModalError('');
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setModalMode(null);
    setEditingManager(null);
    setModalError('');
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setModalError('');
    setErrorMsg('');
    setSuccessMsg('');

    const trimmedName = nameInput.trim();
    const trimmedEmail = emailInput.trim().toLowerCase();

    if (!trimmedName) {
      setModalError('Full name is required.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setModalError('Valid email address is required.');
      return;
    }
    if (modalMode === 'add' && passwordInput.length < 6) {
      setModalError('Password must be at least 6 characters.');
      return;
    }
    if (
      modalMode === 'edit' &&
      passwordInput.length > 0 &&
      passwordInput.length < 6
    ) {
      setModalError('New password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (modalMode === 'add') {
        const res = await fetch('/api/admin/managers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({
            name: trimmedName,
            email: trimmedEmail,
            password: passwordInput,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          manager?: ManagerAccount;
          error?: string;
        } | null;

        if (!res.ok || !data?.manager) {
          setModalError(data?.error ?? 'Failed to create manager account.');
          return;
        }

        setManagers((prev) => [data.manager!, ...prev]);
        setSuccessMsg(`Created manager account for ${data.manager.name}.`);
        setModalMode(null);
      } else if (modalMode === 'edit' && editingManager) {
        const payload: {
          name: string;
          email: string;
          password?: string;
        } = {
          name: trimmedName,
          email: trimmedEmail,
        };
        if (passwordInput.length > 0) {
          payload.password = passwordInput;
        }

        const res = await fetch(`/api/admin/managers/${editingManager.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as {
          manager?: ManagerAccount;
          error?: string;
        } | null;

        if (!res.ok || !data?.manager) {
          setModalError(data?.error ?? 'Failed to update manager account.');
          return;
        }

        setManagers((prev) =>
          prev.map((m) => (m.id === data.manager!.id ? data.manager! : m))
        );
        setSuccessMsg(
          passwordInput
            ? `Updated details and reset password for ${data.manager.name}.`
            : `Updated manager details for ${data.manager.name}.`
        );
        setModalMode(null);
        setEditingManager(null);
      }
    } catch {
      setModalError('Network error while saving manager account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (mgr: ManagerAccount) => {
    if (busyId) return;
    setBusyId(mgr.id);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/admin/managers/${mgr.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ isActive: !mgr.isActive }),
      });
      const data = (await res.json().catch(() => null)) as {
        manager?: ManagerAccount;
        error?: string;
      } | null;
      if (!res.ok || !data?.manager) {
        setErrorMsg(data?.error ?? 'Failed to update manager status.');
        return;
      }
      setManagers((prev) =>
        prev.map((m) => (m.id === data.manager!.id ? data.manager! : m))
      );
      setSuccessMsg(
        `${data.manager.name} is now ${data.manager.isActive ? 'Active' : 'Inactive'}.`
      );
    } catch {
      setErrorMsg('Network error while updating manager status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (mgr: ManagerAccount) => {
    if (busyId) return;
    setBusyId(mgr.id);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/admin/managers/${mgr.id}`, {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.error ?? 'Failed to delete manager account.');
        return;
      }
      setManagers((prev) => prev.filter((m) => m.id !== mgr.id));
      setConfirmDeleteId(null);
      setSuccessMsg(`Deleted manager account for ${mgr.name}.`);
    } catch {
      setErrorMsg('Network error while deleting manager account.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-[#1E1E1E]">
        <div className="flex items-start gap-2.5">
          <Briefcase className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Office Managers (Daily Expense Access Only)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Managers can only sign in to the Daily Expenses tab and cannot
              access employees, attendance, leaves, or payroll.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>+ Add Manager</span>
        </button>
      </div>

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

      {isLoading ? (
        <div className="space-y-2.5">
          <div className="h-11 bg-neutral-100 dark:bg-[#141414] rounded-lg animate-pulse" />
          <div className="h-11 bg-neutral-100 dark:bg-[#141414] rounded-lg animate-pulse" />
        </div>
      ) : managers.length === 0 ? (
        <div className="py-8 text-center border border-dashed border-neutral-200 dark:border-[#222222] rounded-xl">
          <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            No Office Manager accounts yet
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Add a manager account to delegate daily office expense tracking.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-[#222222] text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                <th className="py-2.5 pr-4">Name</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Created</th>
                <th className="py-2.5 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
              {managers.map((mgr) => {
                const isBusy = busyId === mgr.id;
                const isConfirmingDelete = confirmDeleteId === mgr.id;
                return (
                  <tr
                    key={mgr.id}
                    className="hover:bg-neutral-50/70 dark:hover:bg-[#111111]"
                  >
                    <td className="py-3 pr-4 font-semibold text-[#000000] dark:text-white whitespace-nowrap">
                      {mgr.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                      {mgr.email}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                          mgr.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-[#B8F00F]/15 dark:text-[#B8F00F]'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-[#1E1E1E] dark:text-neutral-400'
                        }`}
                      >
                        {mgr.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap tabular-nums">
                      {formatDisplayDate(mgr.createdAt)}
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-xs text-rose-600 dark:text-rose-400 font-medium mr-1">
                            Delete?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(mgr)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#1A1A1A] hover:bg-neutral-200 dark:hover:bg-[#242424] rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(mgr)}
                            title="Edit or reset password"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-[#161616] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-md transition-colors disabled:opacity-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit / Reset</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(mgr)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors disabled:opacity-50 ${
                              mgr.isActive
                                ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70'
                                : 'text-emerald-700 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/15 hover:bg-emerald-100 dark:hover:bg-[#B8F00F]/25'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>
                              {mgr.isActive ? 'Deactivate' : 'Activate'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(mgr.id)}
                            aria-label={`Delete ${mgr.name}`}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Add / Edit Manager Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manager-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="manager-modal-title"
                  className="text-base font-bold text-[#000000] dark:text-white"
                >
                  {modalMode === 'add'
                    ? 'Add Office Manager'
                    : 'Edit Office Manager'}
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {modalMode === 'add'
                    ? 'This account will only have access to Daily Expenses.'
                    : 'Leave password blank to keep the current password.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
                >
                  {modalError}
                </div>
              )}

              <div>
                <label
                  htmlFor="mgr-modal-name"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="mgr-modal-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Ali Raza"
                  disabled={isSubmitting}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <label
                  htmlFor="mgr-modal-email"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  Email Address
                </label>
                <input
                  id="mgr-modal-email"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="manager@identity.com"
                  disabled={isSubmitting}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>

              <div>
                <label
                  htmlFor="mgr-modal-password"
                  className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
                >
                  {modalMode === 'add'
                    ? 'Password (min 6 characters)'
                    : 'Reset Password (optional)'}
                </label>
                <div className="relative">
                  <input
                    id="mgr-modal-password"
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder={
                      modalMode === 'add'
                        ? 'Minimum 6 characters'
                        : 'Leave blank to keep existing'
                    }
                    disabled={isSubmitting}
                    className="w-full pl-3.5 pr-10 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-[#000000] dark:hover:text-white"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#161616] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] hover:bg-[#001C99] rounded-lg disabled:opacity-60"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : modalMode === 'add'
                      ? 'Create Manager'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
