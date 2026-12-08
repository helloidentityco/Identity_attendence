'use client';

import React, { useState } from 'react';
import { Briefcase, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';

export default function DesignationModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const { designations, addDesignation, deleteDesignation } = useApp();

  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a designation name.');
      return;
    }

    setError('');
    setNotice('');
    setIsSaving(true);
    try {
      const res = await addDesignation(trimmed);
      if (!res.ok) {
        setError(res.error ?? 'Failed to add designation.');
        return;
      }
      setName('');
      setNotice(`Added "${res.designation?.name ?? trimmed}".`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setError('');
    setNotice('');
    setDeletingId(id);
    try {
      const res = await deleteDesignation(id);
      if (!res.ok) {
        setError(res.error ?? 'Failed to delete designation.');
      }
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="designation-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            <h2
              id="designation-modal-title"
              className="text-lg font-bold text-[#000000] dark:text-white"
            >
              Manage Designations
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <form onSubmit={handleAdd} className="space-y-3">
            <label
              htmlFor="new-designation-name"
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              New Designation Title
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-designation-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Senior Backend Engineer"
                maxLength={120}
                className="flex-1 px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{isSaving ? 'Adding...' : 'Add'}</span>
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#B8F00F] bg-emerald-50 dark:bg-[#B8F00F]/10 border border-emerald-200 dark:border-[#B8F00F]/30 rounded-lg"
            >
              {notice}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                Existing Designations ({designations.length})
              </p>
            </div>

            {designations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-200 dark:border-[#2A2A2A] p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No designations added yet. Create your first designation above.
              </div>
            ) : (
              <ul className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] border border-neutral-200 dark:border-[#222222] rounded-lg overflow-hidden">
                {designations.map((desig) => (
                  <li
                    key={desig.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-[#0D0D0D] text-sm"
                  >
                    <span className="font-medium text-[#000000] dark:text-white truncate">
                      {desig.name}
                    </span>
                    {confirmDeleteId === desig.id ? (
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={deletingId === desig.id}
                          onClick={() => void handleConfirmDelete(desig.id)}
                          className="px-2 py-1 text-xs font-semibold text-white bg-rose-600 rounded hover:bg-rose-700 disabled:opacity-60"
                        >
                          {deletingId === desig.id ? 'Removing...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-xs font-medium text-neutral-500 hover:text-[#000000] dark:hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(desig.id)}
                        aria-label={`Delete ${desig.name}`}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-neutral-200 dark:border-[#222222] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
