'use client';

import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { NewEmployeeInput, useApp } from '@/context/AppContext';
import { Employee, EmployeeStatus } from '@/types';
import { formatCurrency, formatShiftRange } from '@/lib/timeUtils';
import { EmployeeStatusLabel } from '@/components/StatusLabel';
import EmployeeModal from '@/components/admin/EmployeeModal';
import DesignationModal from '@/components/admin/DesignationModal';

export default function EmployeeDirectory() {
  const {
    employees,
    designations,
    addEmployee,
    updateEmployee,
    deleteEmployee,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [designationFilter, setDesignationFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | EmployeeStatus>(
    'All'
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [designationModalOpen, setDesignationModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const designationOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const d of designations) {
      if (d.name.trim()) unique.add(d.name.trim());
    }
    for (const e of employees) {
      if (e.designation.trim()) unique.add(e.designation.trim());
    }
    return ['All', ...Array.from(unique).sort((a, b) => a.localeCompare(b))];
  }, [designations, employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (
        designationFilter !== 'All' &&
        emp.designation !== designationFilter
      ) {
        return false;
      }
      if (statusFilter !== 'All' && emp.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, designationFilter, statusFilter]);

  const handleOpenAdd = () => {
    setEditingEmployee(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (emp: Employee) => {
    setEditingEmployee(emp);
    setModalOpen(true);
  };

  const handleSave = async (data: NewEmployeeInput, existingId?: string) => {
    setActionError('');
    if (existingId) {
      return updateEmployee(existingId, data);
    }
    return addEmployee(data);
  };

  const handleConfirmDelete = async (id: string) => {
    setActionError('');
    setDeletingId(id);
    try {
      const res = await deleteEmployee(id);
      if (!res.ok) {
        setActionError(res.error ?? 'Unable to delete employee.');
      }
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000] dark:text-white">
            Employee Directory
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Manage team profiles, monthly base compensation, and individual
            shift assignments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setDesignationModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#000000] dark:text-white bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            <span>Add Designation</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-xl"
        >
          {actionError}
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, designation, email..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] text-[#000000] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
            />
          </div>

          <select
            aria-label="Filter by designation"
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
          >
            {designationOptions.map((desig) => (
              <option key={desig} value={desig}>
                {desig === 'All' ? 'All Designations' : desig}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filter by employment status"
          className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] border border-neutral-200/70 dark:border-[#222222] rounded-lg self-start lg:self-auto"
        >
          {(['All', 'Active', 'Inactive'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-[#0023BC] text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl overflow-hidden">
        {filteredEmployees.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#000000] dark:text-white">
              No matching employees found
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Adjust your search query or filters, or add a new team member.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDesignationFilter('All');
                setStatusFilter('All');
              }}
              className="mt-4 px-3.5 py-2 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#222222] bg-neutral-50 dark:bg-[#141414] text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-6">Employee</th>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Designation</th>
                  <th className="py-3 px-4">Assigned Shift</th>
                  <th className="py-3 px-4 text-right">Base Salary</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#1E1E1E] text-sm">
                {filteredEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-neutral-50/80 dark:hover:bg-[#141414] transition-colors"
                  >
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-3">
                        {emp.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={emp.avatarUrl}
                            alt={emp.name}
                            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-[#2A2A2A]"
                          />
                        ) : (
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${emp.avatarColor}`}
                          >
                            {emp.name
                              .split(' ')
                              .map((p) => p[0])
                              .join('')
                              .slice(0, 2)}
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-[#000000] dark:text-white">
                            {emp.name}
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400">
                            {emp.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-600 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-[#000000] dark:text-white font-medium">
                        {emp.designation}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      <div>
                        {formatShiftRange(
                          emp.schedule.startTime,
                          emp.schedule.endTime
                        )}
                      </div>
                      {emp.graceMinutes > 0 && (
                        <div className="text-[11px] text-[#0023BC] dark:text-[#B8F00F] font-medium mt-0.5">
                          +{emp.graceMinutes}m grace
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm font-semibold text-[#000000] dark:text-white tabular-nums whitespace-nowrap">
                      {formatCurrency(emp.monthlyBaseSalary)}
                    </td>
                    <td className="py-3.5 px-4">
                      <EmployeeStatusLabel status={emp.status} />
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(emp)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-neutral-200 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E] transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteId === emp.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === emp.id}
                              onClick={() => void handleConfirmDelete(emp.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60 whitespace-nowrap"
                            >
                              {deletingId === emp.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-[#000000] dark:hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(emp.id)}
                            aria-label={`Delete ${emp.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <EmployeeModal
          key={editingEmployee?.id ?? 'new'}
          editingEmployee={editingEmployee}
          onClose={() => setModalOpen(false)}
          onSave={handleSave}
        />
      )}

      {designationModalOpen && (
        <DesignationModal onClose={() => setDesignationModalOpen(false)} />
      )}
    </div>
  );
}
