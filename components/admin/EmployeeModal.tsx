'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Trash2, Upload, X } from 'lucide-react';
import { Employee, EmployeeStatus } from '@/types';
import { formatLocalDate, formatTime12, timeToMinutes } from '@/lib/timeUtils';
import {
  AuthActionResult,
  NewEmployeeInput,
  useApp,
} from '@/context/AppContext';

interface EmployeeModalProps {
  editingEmployee: Employee | null;
  onClose: () => void;
  onSave: (
    data: NewEmployeeInput,
    existingId?: string
  ) => Promise<AuthActionResult>;
}

function formatSalaryInput(raw: string): string {
  const sanitized = raw.replace(/[^0-9.]/g, '');
  if (!sanitized) return '';

  const firstDotIndex = sanitized.indexOf('.');
  let intPart =
    firstDotIndex === -1 ? sanitized : sanitized.slice(0, firstDotIndex);
  const decPart =
    firstDotIndex === -1
      ? null
      : sanitized.slice(firstDotIndex + 1).replace(/\./g, '');

  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, '');
  }
  if (!intPart && decPart !== null) {
    intPart = '0';
  }

  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== null ? `${formattedInt}.${decPart}` : formattedInt;
}

function parseSalaryInput(formatted: string): number {
  const cleaned = formatted.replace(/,/g, '').trim();
  if (!cleaned || cleaned === '.') return Number.NaN;
  return Number(cleaned);
}

export default function EmployeeModal({
  editingEmployee,
  onClose,
  onSave,
}: EmployeeModalProps) {
  const { uploadEmployeeAvatar, designations } = useApp();
  const salaryInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(editingEmployee?.name ?? '');
  const [email, setEmail] = useState(editingEmployee?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [designation, setDesignation] = useState(
    editingEmployee?.designation ?? ''
  );

  const designationOptions = useMemo(() => {
    const names = designations.map((d) => d.name);
    const current = editingEmployee?.designation?.trim();
    if (
      current &&
      !names.some((n) => n.toLowerCase() === current.toLowerCase())
    ) {
      return [current, ...names];
    }
    return names;
  }, [designations, editingEmployee]);
  const [monthlyBaseSalary, setMonthlyBaseSalary] = useState(() =>
    editingEmployee
      ? formatSalaryInput(String(editingEmployee.monthlyBaseSalary))
      : ''
  );
  const [numericSalary, setNumericSalary] = useState<number>(
    editingEmployee ? editingEmployee.monthlyBaseSalary : Number.NaN
  );
  const [startTime, setStartTime] = useState(
    editingEmployee?.schedule.startTime ?? '09:00'
  );
  const [endTime, setEndTime] = useState(
    editingEmployee?.schedule.endTime ?? '17:00'
  );
  const [graceMinutesInput, setGraceMinutesInput] = useState(
    String(editingEmployee?.graceMinutes ?? 0)
  );
  const [status, setStatus] = useState<EmployeeStatus>(
    editingEmployee?.status ?? 'Active'
  );
  const [joinDate, setJoinDate] = useState(
    editingEmployee?.joinDate ?? formatLocalDate(new Date())
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    editingEmployee?.avatarUrl ?? null
  );
  const [avatarPublicId, setAvatarPublicId] = useState<string | null>(
    editingEmployee?.avatarPublicId ?? null
  );
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSalaryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const selectionStart = e.target.selectionStart ?? rawValue.length;

    const charsBeforeCursor = rawValue
      .slice(0, selectionStart)
      .replace(/[^0-9.]/g, '').length;

    const formatted = formatSalaryInput(rawValue);
    setMonthlyBaseSalary(formatted);
    setNumericSalary(parseSalaryInput(formatted));

    window.requestAnimationFrame(() => {
      const input = salaryInputRef.current;
      if (!input || document.activeElement !== input) return;
      let seen = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (seen === charsBeforeCursor) {
          nextPos = i;
          break;
        }
        if (formatted[i] !== ',') {
          seen++;
        }
      }
      input.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleAvatarSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setIsUploadingAvatar(true);
    try {
      const res = await uploadEmployeeAvatar(file);
      if (!res.ok || !res.avatarUrl) {
        setError(res.error ?? 'Unable to upload profile image.');
        return;
      }
      setAvatarUrl(res.avatarUrl);
      setAvatarPublicId(res.avatarPublicId ?? null);
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isUploadingAvatar) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedDesignation = designation.trim();
    const salaryNum = Number.isFinite(numericSalary)
      ? numericSalary
      : parseSalaryInput(monthlyBaseSalary);

    if (!trimmedName || !trimmedEmail || !trimmedDesignation) {
      setError('Please complete name, email, and designation.');
      return;
    }
    if (!editingEmployee && password.length < 6) {
      setError(
        'Please assign an initial login password (minimum 6 characters).'
      );
      return;
    }
    if (editingEmployee && password.length > 0 && password.length < 6) {
      setError('Updated password must be at least 6 characters.');
      return;
    }
    if (!Number.isFinite(salaryNum) || salaryNum <= 0) {
      setError('Monthly base salary must be a positive number.');
      return;
    }
    if (timeToMinutes(endTime) === timeToMinutes(startTime)) {
      setError('Shift end time must differ from start time.');
      return;
    }

    const trimmedGrace = graceMinutesInput.trim();
    const graceNum = trimmedGrace === '' ? 0 : Number(trimmedGrace);
    if (
      !Number.isFinite(graceNum) ||
      !Number.isInteger(graceNum) ||
      graceNum < 0 ||
      graceNum > 180
    ) {
      setError(
        'Check-in grace time must be a whole number between 0 and 180 minutes.'
      );
      return;
    }

    const cleanSalary = Math.round((salaryNum + Number.EPSILON) * 100) / 100;

    setError('');
    setIsSaving(true);
    try {
      const res = await onSave(
        {
          name: trimmedName,
          email: trimmedEmail,
          ...(password ? { password } : {}),
          designation: trimmedDesignation,
          monthlyBaseSalary: cleanSalary,
          schedule: { startTime, endTime },
          graceMinutes: graceNum,
          status,
          joinDate,
          avatarUrl,
          avatarPublicId,
        },
        editingEmployee?.id
      );

      if (!res.ok) {
        setError(res.error ?? 'Unable to save employee credentials.');
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between shrink-0">
          <div>
            <h2
              id="employee-modal-title"
              className="text-lg font-bold text-[#000000] dark:text-white"
            >
              {editingEmployee ? 'Edit Employee Profile' : 'Add New Employee'}
            </h2>
            {editingEmployee && (
              <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {editingEmployee.employeeCode}
              </p>
            )}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg"
            >
              {error}
            </div>
          )}

          {/* Optional Cloudinary Profile Picture Upload */}
          <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-neutral-200 dark:border-[#222222] bg-neutral-50/60 dark:bg-[#111111]">
            <div className="flex items-center gap-3 min-w-0">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={name || 'Employee avatar'}
                  className="w-11 h-11 rounded-lg object-cover border border-neutral-200 dark:border-[#2A2A2A] shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-[#0023BC] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {(name || 'EM')
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#000000] dark:text-white">
                  Profile Picture
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  {isUploadingAvatar
                    ? 'Uploading to Cloudinary...'
                    : avatarUrl
                      ? 'Stored securely on Cloudinary'
                      : 'Optional · JPG, PNG, WebP (max 5 MB)'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingAvatar || isSaving}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-100 dark:hover:bg-[#1E1E1E] disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{avatarUrl ? 'Replace' : 'Upload'}</span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={isUploadingAvatar || isSaving}
                  onClick={() => {
                    setAvatarUrl(null);
                    setAvatarPublicId(null);
                  }}
                  aria-label="Remove profile picture"
                  className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Jordan Rivera"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Unique Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan.rivera@identity.co"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {editingEmployee
                ? 'Reset Login Password (leave blank to keep existing)'
                : 'Initial Login Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  editingEmployee
                    ? 'Enter new password to reset (min 6 chars)'
                    : 'Assign unique password (min 6 chars)'
                }
                autoComplete="new-password"
                className="w-full pl-3 pr-10 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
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

          <div>
            <label
              htmlFor="employee-designation-select"
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
            >
              Designation
            </label>
            <select
              id="employee-designation-select"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            >
              <option value="" disabled>
                {designationOptions.length === 0
                  ? 'No designations available — add one first'
                  : 'Select a designation...'}
              </option>
              {designationOptions.map((desig) => (
                <option key={desig} value={desig}>
                  {desig}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Salary
              </label>
              <input
                ref={salaryInputRef}
                type="text"
                inputMode="decimal"
                value={monthlyBaseSalary}
                onChange={handleSalaryChange}
                placeholder="Salary"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EmployeeStatus)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Join Date
              </label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-neutral-100 dark:border-[#1E1E1E]">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
              Assigned Work Schedule
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                  Shift Start Time
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                  Shift End Time
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>
            </div>
            <div className="mt-3">
              <label
                htmlFor="employee-grace-minutes"
                className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1"
              >
                Check-In Grace Time (mins)
              </label>
              <input
                id="employee-grace-minutes"
                type="number"
                min={0}
                max={180}
                step={1}
                value={graceMinutesInput}
                onChange={(e) => setGraceMinutesInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              {(() => {
                const parsed = Number(graceMinutesInput.trim());
                const grace =
                  Number.isFinite(parsed) && parsed >= 0
                    ? Math.min(180, Math.floor(parsed))
                    : 0;
                const cutoffMins =
                  (timeToMinutes(startTime) + grace) % (24 * 60);
                const cutoffHHMM = `${String(Math.floor(cutoffMins / 60)).padStart(2, '0')}:${String(cutoffMins % 60).padStart(2, '0')}`;
                return (
                  <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {grace > 0
                      ? `Late starts after ${formatTime12(cutoffHHMM)} (${grace} ${grace === 1 ? 'min' : 'mins'} grace)`
                      : `No grace period — late starts right after ${formatTime12(startTime)}`}
                  </p>
                );
              })()}
            </div>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-neutral-200 dark:border-[#222222]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || isUploadingAvatar}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] disabled:opacity-60 transition-colors"
            >
              {isSaving
                ? 'Saving...'
                : editingEmployee
                  ? 'Save Changes'
                  : 'Create Employee'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
