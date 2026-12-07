'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Search, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  computeHoursWorked,
  formatHoursDuration,
  formatShiftRange,
  timeToMinutes,
} from '@/lib/timeUtils';
import { EmployeeStatusLabel } from '@/components/StatusLabel';

const SHIFT_PRESETS = [
  { label: '08:00 AM – 04:00 PM', startTime: '08:00', endTime: '16:00' },
  { label: '08:30 AM – 04:30 PM', startTime: '08:30', endTime: '16:30' },
  { label: '09:00 AM – 05:00 PM', startTime: '09:00', endTime: '17:00' },
  { label: '09:30 AM – 05:30 PM', startTime: '09:30', endTime: '17:30' },
  { label: '10:00 AM – 06:00 PM', startTime: '10:00', endTime: '18:00' },
];

export default function WorkSchedules() {
  const { employees, updateEmployeeSchedule } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftStart, setDraftStart] = useState('09:00');
  const [draftEnd, setDraftEnd] = useState('17:00');
  const [validationError, setValidationError] = useState('');
  const [savedBannerId, setSavedBannerId] = useState<string | null>(null);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (emp) =>
        emp.name.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q)
    );
  }, [employees, searchQuery]);

  const startEditing = (empId: string, start: string, end: string) => {
    setEditingId(empId);
    setDraftStart(start);
    setDraftEnd(end);
    setValidationError('');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setValidationError('');
  };

  const saveSchedule = async (empId: string) => {
    if (timeToMinutes(draftEnd) <= timeToMinutes(draftStart)) {
      setValidationError('End time must be after start time.');
      return;
    }
    const res = await updateEmployeeSchedule(empId, {
      startTime: draftStart,
      endTime: draftEnd,
    });
    if (!res.ok) {
      setValidationError(res.error ?? 'Failed to save work schedule.');
      return;
    }
    setEditingId(null);
    setValidationError('');
    setSavedBannerId(empId);
    setTimeout(() => setSavedBannerId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            Work Schedule Management
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Configure individual start and end times. Employee check-ins
            automatically evaluate lateness against these assigned shifts.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by employee or dept..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#2A2A2A] text-[#000000] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
          />
        </div>
      </div>

      {validationError && (
        <div className="px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg">
          {validationError}
        </div>
      )}

      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <th className="py-3 px-6">Employee</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Start Time</th>
                <th className="py-3 px-4">End Time</th>
                <th className="py-3 px-4">Scheduled Hours</th>
                <th className="py-3 px-6 text-right">Schedule Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
              {filteredEmployees.map((emp) => {
                const isEditing = editingId === emp.id;
                const scheduledHours = computeHoursWorked(
                  isEditing ? draftStart : emp.schedule.startTime,
                  isEditing ? draftEnd : emp.schedule.endTime
                );

                return (
                  <tr
                    key={emp.id}
                    className={`transition-colors ${
                      isEditing
                        ? 'bg-[#0023BC]/[0.04] dark:bg-[#0023BC]/15'
                        : 'hover:bg-neutral-50/80 dark:hover:bg-[#141414]'
                    }`}
                  >
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-[#000000] dark:text-white">
                        {emp.name}
                      </div>
                      <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        {emp.employeeCode} · {emp.designation}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                      {emp.department}
                    </td>
                    <td className="py-3.5 px-4">
                      <EmployeeStatusLabel status={emp.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      {isEditing ? (
                        <input
                          type="time"
                          aria-label={`Start time for ${emp.name}`}
                          value={draftStart}
                          onChange={(e) => setDraftStart(e.target.value)}
                          className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                        />
                      ) : (
                        <span className="font-mono text-xs text-[#000000] dark:text-neutral-200 tabular-nums">
                          {formatShiftRange(
                            emp.schedule.startTime,
                            emp.schedule.endTime
                          ).split(' – ')[0]}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {isEditing ? (
                        <input
                          type="time"
                          aria-label={`End time for ${emp.name}`}
                          value={draftEnd}
                          onChange={(e) => setDraftEnd(e.target.value)}
                          className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#000000] text-[#000000] dark:text-white border border-neutral-300 dark:border-[#2A2A2A] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC] [color-scheme:light] dark:[color-scheme:dark]"
                        />
                      ) : (
                        <span className="font-mono text-xs text-[#000000] dark:text-neutral-200 tabular-nums">
                          {formatShiftRange(
                            emp.schedule.startTime,
                            emp.schedule.endTime
                          ).split(' – ')[1]}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      {scheduledHours > 0
                        ? formatHoursDuration(scheduledHours)
                        : 'Invalid range'}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {isEditing ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <select
                            aria-label="Apply shift preset"
                            value=""
                            onChange={(e) => {
                              const preset = SHIFT_PRESETS.find(
                                (p) => p.label === e.target.value
                              );
                              if (preset) {
                                setDraftStart(preset.startTime);
                                setDraftEnd(preset.endTime);
                              }
                            }}
                            className="px-2 py-1.5 text-xs bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-neutral-600 dark:text-neutral-300"
                          >
                            <option value="" disabled>
                              Presets...
                            </option>
                            {SHIFT_PRESETS.map((p) => (
                              <option key={p.label} value={p.label}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => saveSchedule(emp.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditing}
                            aria-label="Cancel schedule edit"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          {savedBannerId === emp.id && (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-[#B8F00F] text-[#000000]">
                              Saved
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              startEditing(
                                emp.id,
                                emp.schedule.startTime,
                                emp.schedule.endTime
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit Shift</span>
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
      </div>
    </div>
  );
}
