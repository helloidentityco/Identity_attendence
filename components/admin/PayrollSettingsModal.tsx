'use client';

import React, { useState } from 'react';
import { RotateCcw, Settings2, X } from 'lucide-react';
import {
  CycleDaysMode,
  DEFAULT_PAYROLL_SETTINGS,
  PayrollSettings,
  sanitizeLatePenaltyPolicy,
} from '@/lib/payrollEngine';

export default function PayrollSettingsModal({
  settings,
  onSave,
  onClose,
}: {
  settings: PayrollSettings;
  onSave: (next: PayrollSettings) => void;
  onClose: () => void;
}) {
  const [cycleDaysMode, setCycleDaysMode] = useState<CycleDaysMode>(
    settings.cycleDaysMode
  );
  const [defaultShiftHours, setDefaultShiftHours] = useState(
    String(settings.defaultShiftHours)
  );
  const [holidaysText, setHolidaysText] = useState(
    settings.holidays.join(', ')
  );
  const [graceLates, setGraceLates] = useState(
    String(settings.latePenaltyPolicy.graceLates)
  );
  const [tier1MaxLates, setTier1MaxLates] = useState(
    String(settings.latePenaltyPolicy.tier1MaxLates)
  );
  const [tier1DeductionPerLate, setTier1DeductionPerLate] = useState(
    String(settings.latePenaltyPolicy.tier1DeductionPerLate)
  );
  const [tier2DeductionPerLate, setTier2DeductionPerLate] = useState(
    String(settings.latePenaltyPolicy.tier2DeductionPerLate)
  );
  const [annualQuota, setAnnualQuota] = useState(
    String(settings.paidLeaveQuotas.annual)
  );
  const [sickQuota, setSickQuota] = useState(
    String(settings.paidLeaveQuotas.sick)
  );
  const [casualQuota, setCasualQuota] = useState(
    String(settings.paidLeaveQuotas.casual)
  );

  const handleResetDefaults = () => {
    setCycleDaysMode(DEFAULT_PAYROLL_SETTINGS.cycleDaysMode);
    setDefaultShiftHours(String(DEFAULT_PAYROLL_SETTINGS.defaultShiftHours));
    setHolidaysText('');
    setGraceLates(String(DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy.graceLates));
    setTier1MaxLates(
      String(DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy.tier1MaxLates)
    );
    setTier1DeductionPerLate(
      String(DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy.tier1DeductionPerLate)
    );
    setTier2DeductionPerLate(
      String(DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy.tier2DeductionPerLate)
    );
    setAnnualQuota(String(DEFAULT_PAYROLL_SETTINGS.paidLeaveQuotas.annual));
    setSickQuota(String(DEFAULT_PAYROLL_SETTINGS.paidLeaveQuotas.sick));
    setCasualQuota(String(DEFAULT_PAYROLL_SETTINGS.paidLeaveQuotas.casual));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedShiftHours = Math.max(1, Number(defaultShiftHours) || 8);
    const holidays = holidaysText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));

    const latePenaltyPolicy = sanitizeLatePenaltyPolicy({
      graceLates: Number(graceLates),
      tier1MaxLates: Number(tier1MaxLates),
      tier1DeductionPerLate: Number(tier1DeductionPerLate),
      tier2DeductionPerLate: Number(tier2DeductionPerLate),
    });

    onSave({
      cycleDaysMode,
      defaultShiftHours: parsedShiftHours,
      holidays,
      latePenaltyPolicy,
      paidLeaveQuotas: {
        annual: Math.max(0, Math.floor(Number(annualQuota) || 0)),
        sick: Math.max(0, Math.floor(Number(sickQuota) || 0)),
        casual: Math.max(0, Math.floor(Number(casualQuota) || 0)),
      },
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Payroll Engine Settings"
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#0A0A0A] border border-neutral-200 dark:border-[#222222] rounded-xl shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#222222] flex items-center justify-between bg-neutral-50 dark:bg-[#141414]">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#0023BC] dark:text-[#B8F00F]" />
            <h2 className="text-base font-bold text-[#000000] dark:text-white">
              Payroll Engine &amp; Deduction Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="p-1.5 text-neutral-500 hover:text-[#000000] dark:hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-5 overflow-y-auto text-sm"
        >
          {/* Billing Cycle Days & Shift Hours */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Billing Cycle &amp; Rate Basis
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Cycle Days Basis
                </label>
                <select
                  value={cycleDaysMode}
                  onChange={(e) =>
                    setCycleDaysMode(e.target.value as CycleDaysMode)
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                >
                  <option value="fixed_30">Fixed 30 Days / Month</option>
                  <option value="fixed_26">Fixed 26 Working Days</option>
                  <option value="calendar_working_days">
                    Actual Calendar Working Days (Mon–Fri)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Default Shift Hours
                </label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  step="0.5"
                  value={defaultShiftHours}
                  onChange={(e) => setDefaultShiftHours(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
            </div>

            {cycleDaysMode === 'calendar_working_days' && (
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Excluded Public Holidays (comma-separated YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  value={holidaysText}
                  onChange={(e) => setHolidaysText(e.target.value)}
                  placeholder="2026-12-25, 2026-08-14"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
            )}
          </div>

          {/* Escalating Late Penalty Rules */}
          <div className="space-y-3 pt-4 border-t border-neutral-200 dark:border-[#222222]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Escalating Late Penalty Thresholds
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Grace Lates (0 deduction)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={graceLates}
                  onChange={(e) => setGraceLates(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Tier 1 Upper Limit (e.g., 5)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={tier1MaxLates}
                  onChange={(e) => setTier1MaxLates(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Tier 1 Deduction / Late (days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step="0.05"
                  value={tier1DeductionPerLate}
                  onChange={(e) => setTier1DeductionPerLate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Tier 2 Deduction / Late (days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step="0.05"
                  value={tier2DeductionPerLate}
                  onChange={(e) => setTier2DeductionPerLate(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-[#222222] rounded-lg px-3 py-2">
              Active rule: Lates 1–{Number(graceLates) || 0} = 0d grace · Lates{' '}
              {(Number(graceLates) || 0) + 1}–
              {Math.max(Number(graceLates) || 0, Number(tier1MaxLates) || 0)} ={' '}
              {(Number(tier1DeductionPerLate) || 0).toFixed(2)}d/late · Beyond{' '}
              {Math.max(Number(graceLates) || 0, Number(tier1MaxLates) || 0)} ={' '}
              {(Number(tier2DeductionPerLate) || 0).toFixed(2)}d/late.
            </p>
          </div>

          {/* Annual Paid Leave Quotas */}
          <div className="space-y-3 pt-4 border-t border-neutral-200 dark:border-[#222222]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Annual Paid Leave Quotas (Days / Year)
            </h3>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Annual
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={annualQuota}
                  onChange={(e) => setAnnualQuota(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Sick
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={sickQuota}
                  onChange={(e) => setSickQuota(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Casual / Personal
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={casualQuota}
                  onChange={(e) => setCasualQuota(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#000000] border border-neutral-200 dark:border-[#2A2A2A] rounded-lg text-[#000000] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0023BC]"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-[#222222] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-[#000000] dark:hover:text-white rounded-lg border border-neutral-200 dark:border-[#2A2A2A]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>
            <div className="flex items-center gap-2">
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
                Save &amp; Recalculate
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
