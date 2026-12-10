import { AttendanceStatus } from '@/types';

/**
 * Formats a Date object into local YYYY-MM-DD (avoids UTC timezone off-by-one bugs).
 */
export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date object into local YYYY-MM.
 */
export function formatLocalMonth(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Formats a Date object into local 24h HH:mm.
 */
export function formatLocalTime24(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Converts "HH:mm" (24h) to total minutes since midnight.
 */
export function timeToMinutes(time24: string): number {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return h * 60 + m;
}

/**
 * Formats "HH:mm" (24h) into "09:00 AM" for executive display.
 */
export function formatTime12(time24: string | null): string {
  if (!time24) return '—';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return '—';
  const period = h >= 12 ? 'PM' : 'AM';
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${String(displayHour).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Formats a WorkSchedule pair into "09:00 AM – 05:00 PM".
 */
export function formatShiftRange(startTime: string, endTime: string): string {
  return `${formatTime12(startTime)} – ${formatTime12(endTime)}`;
}

/**
 * Evaluates checkInTime against scheduledStart (both HH:mm).
 * Strict comparison: if checkInMinutes > startMinutes, marks Late and returns lateMinutes.
 */
export function evaluateCheckIn(
  checkInTime: string,
  scheduledStart: string
): { status: Extract<AttendanceStatus, 'On Time' | 'Late'>; lateMinutes: number } {
  const checkInMins = timeToMinutes(checkInTime);
  const startMins = timeToMinutes(scheduledStart);
  const diff = checkInMins - startMins;
  if (diff > 0) {
    return { status: 'Late', lateMinutes: diff };
  }
  return { status: 'On Time', lateMinutes: 0 };
}

/**
 * Computes elapsed hours worked between checkInTime and checkOutTime (decimal hours, >= 0).
 * Supports overnight shifts where checkOutTime crosses midnight (checkOutTime < checkInTime).
 */
export function computeHoursWorked(
  checkInTime: string | null,
  checkOutTime: string | null
): number {
  if (!checkInTime || !checkOutTime) return 0;
  const inMins = timeToMinutes(checkInTime);
  let outMins = timeToMinutes(checkOutTime);
  if (outMins === inMins) return 0;
  if (outMins < inMins) {
    outMins += 24 * 60;
  }
  return Number(((outMins - inMins) / 60).toFixed(2));
}

/**
 * Formats decimal hours (e.g., 7.75) as "7h 45m".
 */
export function formatHoursDuration(hours: number): string {
  if (!hours || hours <= 0) return '—';
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (m === 0) return `${h}h 00m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Formats late minutes as "24 mins late" or "1h 12m late".
 */
export function formatLateDuration(lateMinutes: number): string {
  if (!lateMinutes || lateMinutes <= 0) return '—';
  if (lateMinutes < 60) {
    return `${lateMinutes} ${lateMinutes === 1 ? 'min' : 'mins'} late`;
  }
  const h = Math.floor(lateMinutes / 60);
  const m = lateMinutes % 60;
  return m === 0 ? `${h}h late` : `${h}h ${m}m late`;
}

/**
 * Formats overtime minutes as "+5m OT" or "+1h 15m OT".
 */
export function formatOvertimeDuration(overtimeMinutes: number): string {
  if (!overtimeMinutes || overtimeMinutes <= 0) return '—';
  if (overtimeMinutes < 60) {
    return `+${overtimeMinutes}m OT`;
  }
  const h = Math.floor(overtimeMinutes / 60);
  const m = overtimeMinutes % 60;
  return m === 0 ? `+${h}h OT` : `+${h}h ${m}m OT`;
}

/**
 * Formats YYYY-MM-DD as "Dec 02, 2026".
 */
export function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

/**
 * Formats YYYY-MM as "December 2026".
 */
export function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Counts inclusive weekday/calendar days between startDate and endDate (YYYY-MM-DD).
 * Uses business days (Mon-Fri) by default, falling back to calendar days if weekend-only.
 */
export function calculateLeaveDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  if (end < start) return 0;

  let businessDays = 0;
  let totalDays = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    totalDays++;
    const day = cursor.getDay();
    if (day !== 0) {
      businessDays++;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return businessDays > 0 ? businessDays : totalDays;
}

/**
 * Expands inclusive YYYY-MM-DD leave date range into business days (Mon-Fri),
 * falling back to all calendar days when the range is weekend-only.
 */
export function expandLeaveDates(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate) return [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  if (end < start) return [];

  const businessDays: string[] = [];
  const allDays: string[] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const iso = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`;
    allDays.push(iso);
    const dow = cursor.getUTCDay();
    if (dow !== 0) {
      businessDays.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return businessDays.length > 0 ? businessDays : allDays;
}

/**
 * Formats monthly salary as a plain formatted number without currency symbol or decimals.
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Formats amounts with 2 decimal places as a plain formatted number without currency symbol.
 */
export function formatCurrencyExact(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Adds minutes to a "HH:mm" string and returns "HH:mm".
 */
export function addMinutesToTime(time24: string, deltaMinutes: number): string {
  const total = Math.max(0, Math.min(23 * 60 + 59, timeToMinutes(time24) + deltaMinutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Computes the midpoint HH:mm of a shift (supports overnight shifts) for default Half Day end time.
 */
export function computeHalfDayDefaultEnd(
  shiftStart: string,
  shiftEnd: string
): string {
  const startMins = timeToMinutes(shiftStart);
  let endMins = timeToMinutes(shiftEnd);
  if (endMins <= startMins) {
    endMins += 24 * 60;
  }
  const halfMins = Math.max(60, Math.round((endMins - startMins) / 2));
  const targetMins = (startMins + halfMins) % (24 * 60);
  const h = Math.floor(targetMins / 60);
  const m = targetMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Computes a live preview of On-Time/Late/Offset/Overtime for Manual Present entry.
 */
export function computeManualPresentPreview(params: {
  checkInTime: string;
  checkOutTime: string;
  shiftStart: string;
  shiftEnd: string;
  graceMinutes?: number;
}): {
  lateMinutes: number;
  lateOffsetMinutes: number;
  effectiveLateMinutes: number;
  overtimeMinutes: number;
  label: string;
} {
  const startMins = timeToMinutes(params.shiftStart);
  let endMins = timeToMinutes(params.shiftEnd);
  if (
    params.shiftEnd === '00:00' ||
    params.shiftEnd === '24:00' ||
    endMins <= startMins
  ) {
    endMins += 24 * 60;
  }

  const overtimeStartMins = Math.max(24 * 60, endMins);

  const inMins = timeToMinutes(params.checkInTime);
  const grace =
    typeof params.graceMinutes === 'number' && Number.isFinite(params.graceMinutes)
      ? Math.max(0, Math.floor(params.graceMinutes))
      : 0;
  const rawLateMinutes = Math.max(0, inMins - startMins);
  const lateMinutes = rawLateMinutes <= grace ? 0 : rawLateMinutes;

  let extraMinutes = 0;
  if (params.checkOutTime) {
    let outMins = timeToMinutes(params.checkOutTime);
    if (outMins < inMins) {
      outMins += 24 * 60;
    }
    extraMinutes = Math.max(0, outMins - overtimeStartMins);
  }

  const lateOffsetMinutes = Math.min(lateMinutes, extraMinutes);
  const effectiveLateMinutes = Math.max(0, lateMinutes - lateOffsetMinutes);
  const overtimeMinutes = Math.max(0, extraMinutes - lateOffsetMinutes);

  let label =
    rawLateMinutes > 0 && grace > 0
      ? `On Time · 0 mins late (within ${grace}m grace)`
      : 'On Time · 0 mins late';
  if (lateMinutes > 0 && effectiveLateMinutes === 0) {
    label =
      overtimeMinutes > 0
        ? `Late Covered · ${lateMinutes}m late covered · +${overtimeMinutes}m OT`
        : `Late Covered · ${lateMinutes}m late covered`;
  } else if (effectiveLateMinutes > 0) {
    label =
      lateOffsetMinutes > 0
        ? `Late · ${effectiveLateMinutes} mins late (${lateOffsetMinutes}m covered)`
        : `Late · ${effectiveLateMinutes} ${effectiveLateMinutes === 1 ? 'min' : 'mins'} late`;
  } else if (overtimeMinutes > 0) {
    label =
      rawLateMinutes > 0 && grace > 0
        ? `On Time · +${overtimeMinutes}m OT (within ${grace}m grace)`
        : `On Time · +${overtimeMinutes}m OT`;
  }

  return {
    lateMinutes,
    lateOffsetMinutes,
    effectiveLateMinutes,
    overtimeMinutes,
    label,
  };
}
