'use client';

import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  ComputedPayrollSlip,
  EmployeeMonthlyAdjustments,
  PayrollAdjustmentItem,
} from '@/lib/payrollEngine';
import { formatCurrencyExact, formatMonthLabel } from '@/lib/timeUtils';

const ALLOWANCE_PRESETS = ['Medical Allowance', 'Transport Stipend', 'Performance Bonus'];
const DEDUCTION_PRESETS = ['Salary Advance', 'Income Tax', 'Equipment Recovery'];

function formatAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  const dotIdx = cleaned.indexOf('.');
  const integerRaw = dotIdx === -1 ? cleaned : cleaned.slice(0, dotIdx);
  const decimalRaw =
    dotIdx === -1 ? '' : cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
  const normalizedInt = integerRaw.replace(/^0+(?=\d)/, '');
  const formattedInt = normalizedInt.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dotIdx === -1 ? formattedInt : `${formattedInt || '0'}.${decimalRaw}`;
}

function parseAmountInput(formatted: string): number {
  const num = Number(formatted.replace(/,/g, ''));
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export default function PayrollAdjustmentsModal({
  slip,
  onSave,
  onClose,
}: {
  slip: ComputedPayrollSlip;
  onSave: (adjustments: EmployeeMonthlyAdjustments) => void;
  onClose: () => void;
}) {
  const [allowances, setAllowances] = useState<PayrollAdjustmentItem[]>(
    slip.allowances
  );
  const [manualDeductions, setManualDeductions] = useState<
    PayrollAdjustmentItem[]
  >(slip.manualDeductions);

  const [newAllowanceLabel, setNewAllowanceLabel] = useState('');
  const [newAllowanceAmount, setNewAllowanceAmount] = useState('');
  const [newDeductionLabel, setNewDeductionLabel] = useState('');
  const [newDeductionAmount, setNewDeductionAmount] = useState('');

  const handleAddAllowance = () => {
    const label = newAllowanceLabel.trim();
    const amount = parseAmountInput(newAllowanceAmount);
    if (!label || amount <= 0) return;
    setAllowances((prev) => [
      ...prev,
      { id: `alw-${Date.now()}-${prev.length}`, label, amount },
    ]);
    setNewAllowanceLabel('');
    setNewAllowanceAmount('');
  };

  const handleAddDeduction = () => {
    const label = newDeductionLabel.trim();
    const amount = parseAmountInput(newDeductionAmount);
    if (!label || amount <= 0) return;
    setManualDeductions((prev) => [
      ...prev,
      { id: `ded-${Date.now()}-${prev.length}`, label, amount },
    ]);
    setNewDeductionLabel('');
    setNewDeductionAmount('');
  };

  const totalAllowances = allowances.reduce((s, a) => s + a.amount, 0);
  const totalManualDeductions = manualDeductions.reduce(
    (s, d) => s + d.amount,
    0
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ allowances, manualDeductions });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Monthly Allowances and Deductions"
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between bg-neutral-50 dark:bg-[#141414]">
          <div>
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Allowances &amp; Manual Deductions
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {slip.employeeName} ({slip.employeeCode}) ·{' '}
              {formatMonthLabel(slip.month)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close adjustments modal"
            className="p-1.5 text-neutral-500 hover:text-[#000000] dark:hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6 overflow-y-auto">
          {/* Allowances */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-[#B8F00F]">
                Allowances (+ Earnings)
              </h3>
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-[#B8F00F] tabular-nums">
                +{formatCurrencyExact(totalAllowances)}
              </span>
            </div>

            {allowances.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No allowances added for this cycle.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {allowances.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg text-xs"
                  >
                    <span className="font-medium text-[#000000] dark:text-white">
                      {item.label}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-emerald-700 dark:text-[#B8F00F] tabular-nums">
                        +{formatCurrencyExact(item.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAllowances((prev) =>
                            prev.filter((a) => a.id !== item.id)
                          )
                        }
                        aria-label={`Remove ${item.label}`}
                        className="text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-1.5">
              {ALLOWANCE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewAllowanceLabel(preset)}
                  className="px-2 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#1A1A1A] hover:bg-neutral-200 dark:hover:bg-[#242424] rounded"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newAllowanceLabel}
                onChange={(e) => setNewAllowanceLabel(e.target.value)}
                placeholder="Allowance label (e.g. Bonus)"
                className="sm:col-span-6 px-3 py-2 text-xs bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <input
                type="text"
                inputMode="decimal"
                value={newAllowanceAmount}
                onChange={(e) =>
                  setNewAllowanceAmount(formatAmountInput(e.target.value))
                }
                placeholder="Amount"
                className="sm:col-span-4 px-3 py-2 text-xs font-mono bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <button
                type="button"
                onClick={handleAddAllowance}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#000000] bg-[#B8F00F] rounded-lg hover:brightness-95 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Manual Deductions */}
          <div className="space-y-3 pt-4 border-t border-neutral-200 dark:border-[#222222]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                Manual Deductions (- Deductions)
              </h3>
              <span className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                -{formatCurrencyExact(totalManualDeductions)}
              </span>
            </div>

            {manualDeductions.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No manual deductions added for this cycle.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {manualDeductions.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg text-xs"
                  >
                    <span className="font-medium text-[#000000] dark:text-white">
                      {item.label}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                        -{formatCurrencyExact(item.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setManualDeductions((prev) =>
                            prev.filter((d) => d.id !== item.id)
                          )
                        }
                        aria-label={`Remove ${item.label}`}
                        className="text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-1.5">
              {DEDUCTION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewDeductionLabel(preset)}
                  className="px-2 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-[#1A1A1A] hover:bg-neutral-200 dark:hover:bg-[#242424] rounded"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newDeductionLabel}
                onChange={(e) => setNewDeductionLabel(e.target.value)}
                placeholder="Deduction label (e.g. Advance)"
                className="sm:col-span-6 px-3 py-2 text-xs bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <input
                type="text"
                inputMode="decimal"
                value={newDeductionAmount}
                onChange={(e) =>
                  setNewDeductionAmount(formatAmountInput(e.target.value))
                }
                placeholder="Amount"
                className="sm:col-span-4 px-3 py-2 text-xs font-mono bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
              />
              <button
                type="button"
                onClick={handleAddDeduction}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-white dark:text-black rounded-lg hover:opacity-90 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-[#222222] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-[#141414] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg hover:bg-neutral-50 dark:hover:bg-[#1E1E1E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0023BC] rounded-lg hover:bg-[#001C99] transition-colors"
            >
              Save Adjustments
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
