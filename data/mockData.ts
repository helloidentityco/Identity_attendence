import {
  AppPersistedState,
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  LeaveRequest,
} from '@/types';
import {
  addMinutesToTime,
  computeHoursWorked,
  formatLocalDate,
  formatLocalMonth,
} from '@/lib/timeUtils';
import {
  createDefaultAdminCredential,
  createEmployeeCredential,
} from '@/lib/auth';
import {
  buildAdjustmentKey,
  buildPayslipId,
  computeMonthlyPayrollRun,
  DEFAULT_PAYROLL_SETTINGS,
  EmployeeMonthlyAdjustments,
  PayrollSlipStatus,
  PersistedPayrollState,
} from '@/lib/payrollEngine';

export interface DemoTestAccount {
  id: string;
  name: string;
  employeeCode: string;
  department: string;
  email: string;
  password: string;
  status: Employee['status'];
}

export const DEMO_ADMIN_CREDENTIAL = {
  email: 'admin@identity.com',
  password: ['Identity', '@', '2026'].join(''),
};

export const DEMO_EMPLOYEE_CREDENTIALS: DemoTestAccount[] = [
  {
    id: 'emp-01',
    name: 'Hassan Raza',
    employeeCode: 'EMP-101',
    department: 'Engineering',
    email: 'hassan.raza@identity.co',
    password: ['Hassan', '@', '101'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-02',
    name: 'Rohan Kapoor',
    employeeCode: 'EMP-102',
    department: 'Engineering',
    email: 'rohan.kapoor@identity.co',
    password: ['Rohan', '@', '102'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-03',
    name: 'Faiz Siddiqui',
    employeeCode: 'EMP-103',
    department: 'Product Design',
    email: 'faiz.siddiqui@identity.co',
    password: ['Faiz', '@', '103'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-04',
    name: 'Mudabbir Ali',
    employeeCode: 'EMP-104',
    department: 'Operations',
    email: 'mudabbir.ali@identity.co',
    password: ['Mudabbir', '@', '104'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-05',
    name: 'Shamir Khan',
    employeeCode: 'EMP-105',
    department: 'Finance',
    email: 'shamir.khan@identity.co',
    password: ['Shamir', '@', '105'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-06',
    name: 'Elena Vance',
    employeeCode: 'EMP-106',
    department: 'Customer Success',
    email: 'elena.vance@identity.co',
    password: ['Elena', '@', '106'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-07',
    name: 'Sofia Lindqvist',
    employeeCode: 'EMP-107',
    department: 'People & HR',
    email: 'sofia.lindqvist@identity.co',
    password: ['Sofia', '@', '107'].join(''),
    status: 'Active',
  },
  {
    id: 'emp-08',
    name: 'Tariq Mansoor',
    employeeCode: 'EMP-108',
    department: 'Engineering',
    email: 'tariq.mansoor@identity.co',
    password: ['Tariq', '@', '108'].join(''),
    status: 'Inactive',
  },
];

const credFor = (id: string) => {
  const match = DEMO_EMPLOYEE_CREDENTIALS.find((c) => c.id === id);
  return createEmployeeCredential(
    match?.password ?? 'Identity@2026',
    `emp-seed-${id}`
  );
};

export const SEED_EMPLOYEES: Employee[] = [
  {
    id: 'emp-01',
    employeeCode: 'EMP-101',
    name: 'Hassan Raza',
    email: 'hassan.raza@identity.co',
    ...credFor('emp-01'),
    department: 'Engineering',
    designation: 'Staff Frontend Engineer',
    monthlyBaseSalary: 10800,
    schedule: { startTime: '09:00', endTime: '17:00' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2024-03-11',
    avatarColor: 'bg-[#0023BC] text-white',
  },
  {
    id: 'emp-02',
    employeeCode: 'EMP-102',
    name: 'Rohan Kapoor',
    email: 'rohan.kapoor@identity.co',
    ...credFor('emp-02'),
    department: 'Engineering',
    designation: 'Backend Systems Lead',
    monthlyBaseSalary: 11400,
    schedule: { startTime: '09:30', endTime: '17:30' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2023-11-04',
    avatarColor: 'bg-[#000000] text-white dark:bg-white dark:text-black',
  },
  {
    id: 'emp-03',
    employeeCode: 'EMP-103',
    name: 'Faiz Siddiqui',
    email: 'faiz.siddiqui@identity.co',
    ...credFor('emp-03'),
    department: 'Product Design',
    designation: 'Principal Product Designer',
    monthlyBaseSalary: 9600,
    schedule: { startTime: '08:30', endTime: '16:30' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2024-06-17',
    avatarColor: 'bg-[#B8F00F] text-[#000000]',
  },
  {
    id: 'emp-04',
    employeeCode: 'EMP-104',
    name: 'Mudabbir Ali',
    email: 'mudabbir.ali@identity.co',
    ...credFor('emp-04'),
    department: 'Operations',
    designation: 'Operations Manager',
    monthlyBaseSalary: 8200,
    schedule: { startTime: '08:00', endTime: '16:00' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2023-08-21',
    avatarColor: 'bg-[#0023BC] text-white',
  },
  {
    id: 'emp-05',
    employeeCode: 'EMP-105',
    name: 'Shamir Khan',
    email: 'shamir.khan@identity.co',
    ...credFor('emp-05'),
    department: 'Finance',
    designation: 'Senior Financial Analyst',
    monthlyBaseSalary: 8900,
    schedule: { startTime: '09:00', endTime: '17:00' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2024-01-15',
    avatarColor: 'bg-[#000000] text-white dark:bg-white dark:text-black',
  },
  {
    id: 'emp-06',
    employeeCode: 'EMP-106',
    name: 'Elena Vance',
    email: 'elena.vance@identity.co',
    ...credFor('emp-06'),
    department: 'Customer Success',
    designation: 'Enterprise Account Lead',
    monthlyBaseSalary: 7400,
    schedule: { startTime: '10:00', endTime: '18:00' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2024-09-02',
    avatarColor: 'bg-[#B8F00F] text-[#000000]',
  },
  {
    id: 'emp-07',
    employeeCode: 'EMP-107',
    name: 'Sofia Lindqvist',
    email: 'sofia.lindqvist@identity.co',
    ...credFor('emp-07'),
    department: 'People & HR',
    designation: 'People Operations Specialist',
    monthlyBaseSalary: 6800,
    schedule: { startTime: '08:30', endTime: '16:30' },
    graceMinutes: 0,
    status: 'Active',
    joinDate: '2025-02-10',
    avatarColor: 'bg-[#0023BC] text-white',
  },
  {
    id: 'emp-08',
    employeeCode: 'EMP-108',
    name: 'Tariq Mansoor',
    email: 'tariq.mansoor@identity.co',
    ...credFor('emp-08'),
    department: 'Engineering',
    designation: 'QA Automation Engineer',
    monthlyBaseSalary: 7900,
    schedule: { startTime: '09:00', endTime: '17:00' },
    graceMinutes: 0,
    status: 'Inactive',
    joinDate: '2023-05-12',
    avatarColor: 'bg-neutral-700 text-white',
  },
];

function seededValue(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

/**
 * Expands a leave date range into YYYY-MM-DD strings (weekdays preferred, fallback to all days if weekend-only).
 */
export function expandLeaveDates(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  if (end < start) return [];

  const weekdays: string[] = [];
  const allDays: string[] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    const formatted = formatLocalDate(cursor);
    allDays.push(formatted);
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) {
      weekdays.push(formatted);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return weekdays.length > 0 ? weekdays : allDays;
}

function buildSeedLeaveRequests(referenceDate: Date): LeaveRequest[] {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();

  const fmt = (monthOffset: number, day: number) => {
    const d = new Date(y, m + monthOffset, day);
    return formatLocalDate(d);
  };

  return [
    {
      id: 'leave-01',
      employeeId: 'emp-01',
      leaveType: 'Annual Leave',
      startDate: fmt(0, 14),
      endDate: fmt(0, 16),
      days: 3,
      reason: 'Scheduled family travel out of state.',
      status: 'Pending',
      submittedAt: fmt(0, 1),
    },
    {
      id: 'leave-02',
      employeeId: 'emp-01',
      leaveType: 'Sick Leave',
      startDate: fmt(-1, 12),
      endDate: fmt(-1, 13),
      days: 2,
      reason: 'Seasonal flu recovery and rest.',
      status: 'Approved - Paid',
      submittedAt: fmt(-1, 11),
      reviewedAt: fmt(-1, 11),
      reviewerNote: 'Covered under annual medical allowance.',
    },
    {
      id: 'leave-03',
      employeeId: 'emp-01',
      leaveType: 'Personal Leave',
      startDate: fmt(-1, 24),
      endDate: fmt(-1, 24),
      days: 1,
      reason: 'Home utility inspection appointment.',
      status: 'Approved - Unpaid',
      submittedAt: fmt(-1, 20),
      reviewedAt: fmt(-1, 21),
      reviewerNote: 'Approved as unpaid personal day.',
    },
    {
      id: 'leave-04',
      employeeId: 'emp-02',
      leaveType: 'Annual Leave',
      startDate: fmt(0, 21),
      endDate: fmt(0, 23),
      days: 3,
      reason: 'Year-end travel commitments.',
      status: 'Pending',
      submittedAt: fmt(0, 2),
    },
    {
      id: 'leave-05',
      employeeId: 'emp-03',
      leaveType: 'Emergency Leave',
      startDate: fmt(-1, 6),
      endDate: fmt(-1, 7),
      days: 2,
      reason: 'Urgent household repair emergency.',
      status: 'Approved - Paid',
      submittedAt: fmt(-1, 6),
      reviewedAt: fmt(-1, 6),
      reviewerNote: 'Emergency paid leave approved.',
    },
    {
      id: 'leave-06',
      employeeId: 'emp-05',
      leaveType: 'Annual Leave',
      startDate: fmt(-1, 18),
      endDate: fmt(-1, 21),
      days: 4,
      reason: 'International conference & personal break.',
      status: 'Rejected',
      submittedAt: fmt(-1, 4),
      reviewedAt: fmt(-1, 5),
      reviewerNote: 'Overlaps with quarter-end financial close window.',
    },
    {
      id: 'leave-07',
      employeeId: 'emp-06',
      leaveType: 'Annual Leave',
      startDate: formatLocalDate(referenceDate),
      endDate: formatLocalDate(referenceDate),
      days: 1,
      reason: 'Scheduled personal day off.',
      status: 'Approved - Paid',
      submittedAt: fmt(-1, 26),
      reviewedAt: fmt(-1, 27),
      reviewerNote: 'Approved with full pay.',
    },
    {
      id: 'leave-08',
      employeeId: 'emp-04',
      leaveType: 'Sick Leave',
      startDate: fmt(0, 8),
      endDate: fmt(0, 9),
      days: 2,
      reason: 'Dental surgery and recovery.',
      status: 'Pending',
      submittedAt: fmt(0, 1),
    },
    {
      id: 'leave-09',
      employeeId: 'emp-04',
      leaveType: 'Personal Leave',
      startDate: fmt(-1, 14),
      endDate: fmt(-1, 15),
      days: 2,
      reason: 'Relocation and lease signing errands.',
      status: 'Approved - Unpaid',
      submittedAt: fmt(-1, 10),
      reviewedAt: fmt(-1, 11),
      reviewerNote: 'Approved as unpaid personal leave.',
    },
  ];
}

function buildSeedAttendance(
  employees: Employee[],
  leaveRequests: LeaveRequest[],
  referenceDate: Date
): AttendanceRecord[] {
  const records: AttendanceRecord[] = [];
  const todayStr = formatLocalDate(referenceDate);

  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth();

  // Map approved leave requests directly onto employee+date keys so Attendance & Leave stay 100% consistent
  const approvedLeaveMap = new Map<
    string,
    { status: 'Paid Leave' | 'Unpaid Leave'; note: string }
  >();

  leaveRequests.forEach((req) => {
    if (
      req.status !== 'Approved - Paid' &&
      req.status !== 'Approved - Unpaid'
    ) {
      return;
    }
    const mappedStatus: 'Paid Leave' | 'Unpaid Leave' =
      req.status === 'Approved - Paid' ? 'Paid Leave' : 'Unpaid Leave';
    const dates = expandLeaveDates(req.startDate, req.endDate);
    dates.forEach((d) => {
      approvedLeaveMap.set(`${req.employeeId}::${d}`, {
        status: mappedStatus,
        note: req.reviewerNote || `${req.leaveType} (${req.status})`,
      });
    });
  });

  const startDate = new Date(currentYear, currentMonth - 1, 1);
  const endDate = new Date(
    currentYear,
    currentMonth,
    referenceDate.getDate()
  );

  const cursor = new Date(startDate);
  let seq = 1;

  while (cursor <= endDate) {
    const dayOfWeek = cursor.getDay();
    const dateStr = formatLocalDate(cursor);
    const isToday = dateStr === todayStr;

    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      employees.forEach((emp, empIdx) => {
        if (emp.status === 'Inactive' && cursor.getMonth() === currentMonth) {
          return;
        }

        // Check approved leave map first
        const leaveHit = approvedLeaveMap.get(`${emp.id}::${dateStr}`);
        if (leaveHit) {
          records.push({
            id: `att-${seq++}`,
            employeeId: emp.id,
            date: dateStr,
            scheduledStart: emp.schedule.startTime,
            scheduledEnd: emp.schedule.endTime,
            checkInTime: null,
            checkOutTime: null,
            status: leaveHit.status,
            lateMinutes: 0,
            hoursWorked: 0,
            notes: leaveHit.note,
          });
          return;
        }

        // Keep Elena Vance (emp-01) and Marcus Chen (emp-02) open on Today for live check-in testing
        if (isToday && (emp.id === 'emp-01' || emp.id === 'emp-02')) {
          return;
        }

        if (isToday) {
          let todayStatus: AttendanceStatus = 'On Time';
          let checkIn: string | null = addMinutesToTime(emp.schedule.startTime, -4);
          let lateMins = 0;

          if (emp.id === 'emp-03') {
            todayStatus = 'Late';
            lateMins = 18;
            checkIn = addMinutesToTime(emp.schedule.startTime, lateMins);
          } else if (emp.id === 'emp-07') {
            todayStatus = 'On Time';
            checkIn = addMinutesToTime(emp.schedule.startTime, -9);
          }

          records.push({
            id: `att-${seq++}`,
            employeeId: emp.id,
            date: dateStr,
            scheduledStart: emp.schedule.startTime,
            scheduledEnd: emp.schedule.endTime,
            checkInTime: checkIn,
            checkOutTime: null,
            status: todayStatus,
            lateMinutes: lateMins,
            hoursWorked: 0,
          });
          return;
        }

        // Deterministic historical logs demonstrating 0, 1-2, 3-4, and 5+ late milestones
        const roll = seededValue(
          cursor.getDate() * 31 + (cursor.getMonth() + 1) * 17 + empIdx * 13
        );

        // Give Marcus Chen (emp-02) higher late probability in previous month so 5+ milestone shows clearly
        const lateCutoff =
          emp.id === 'emp-02' ? 0.38 : emp.id === 'emp-03' ? 0.28 : 0.16;

        let status: AttendanceStatus = 'On Time';
        let checkInTime: string | null = null;
        let checkOutTime: string | null = null;
        let lateMinutes = 0;
        let notes: string | undefined;

        if (
          emp.id === 'emp-03' &&
          cursor.getMonth() === (currentMonth + 11) % 12 &&
          cursor.getDate() === 16
        ) {
          status = 'Half-Day';
          checkInTime = emp.schedule.startTime;
          checkOutTime = addMinutesToTime(emp.schedule.startTime, 240);
          notes = 'Approved half-day early departure';
        } else if (roll < 0.03) {
          status = 'Absent';
          notes = 'No check-in recorded';
        } else if (roll < 0.03 + lateCutoff) {
          status = 'Late';
          lateMinutes = Math.floor(seededValue(seq * 7 + empIdx) * 36 + 5);
          checkInTime = addMinutesToTime(emp.schedule.startTime, lateMinutes);
          checkOutTime = addMinutesToTime(
            emp.schedule.endTime,
            Math.floor(lateMinutes / 2)
          );
        } else {
          status = 'On Time';
          const earlyOffset = -Math.floor(seededValue(seq * 5 + empIdx) * 12);
          checkInTime = addMinutesToTime(emp.schedule.startTime, earlyOffset);
          checkOutTime = addMinutesToTime(emp.schedule.endTime, 2);
        }

        const hoursWorked = computeHoursWorked(checkInTime, checkOutTime);

        records.push({
          id: `att-${seq++}`,
          employeeId: emp.id,
          date: dateStr,
          scheduledStart: emp.schedule.startTime,
          scheduledEnd: emp.schedule.endTime,
          checkInTime,
          checkOutTime,
          status,
          lateMinutes,
          hoursWorked,
          notes,
        });
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return records.sort((a, b) => b.date.localeCompare(a.date));
}

export function createSeedState(
  referenceDate: Date = new Date()
): AppPersistedState {
  const leaveRequests = buildSeedLeaveRequests(referenceDate);
  const attendanceRecords = buildSeedAttendance(
    SEED_EMPLOYEES,
    leaveRequests,
    referenceDate
  );

  return {
    employees: SEED_EMPLOYEES,
    attendanceRecords,
    leaveRequests,
    adminCredentials: createDefaultAdminCredential(),
    session: {
      currentUser: null,
    },
  };
}

/**
 * Generates realistic seed payroll settings, allowances, manual deductions,
 * slip statuses, and initial payroll runs for the previous and current months.
 */
export function createSeedPayrollState(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  leaveRequests: LeaveRequest[],
  referenceDate: Date = new Date()
): PersistedPayrollState {
  const currentMonth = formatLocalMonth(referenceDate);
  const prevDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() - 1,
    1
  );
  const prevMonth = formatLocalMonth(prevDate);

  const adjustments: Record<string, EmployeeMonthlyAdjustments> = {};
  const seedMonths = [prevMonth, currentMonth];

  for (const m of seedMonths) {
    adjustments[buildAdjustmentKey(m, 'emp-01')] = {
      allowances: [
        { id: `alw-${m}-01-1`, label: 'Medical Allowance', amount: 450 },
        { id: `alw-${m}-01-2`, label: 'Transport Stipend', amount: 250 },
      ],
      manualDeductions: [
        { id: `ded-${m}-01-1`, label: 'Income Tax', amount: 320 },
      ],
    };
    adjustments[buildAdjustmentKey(m, 'emp-02')] = {
      allowances: [
        { id: `alw-${m}-02-1`, label: 'Medical Allowance', amount: 450 },
        { id: `alw-${m}-02-2`, label: 'On-Call Readiness', amount: 300 },
      ],
      manualDeductions: [
        { id: `ded-${m}-02-1`, label: 'Salary Advance', amount: 400 },
        { id: `ded-${m}-02-2`, label: 'Income Tax', amount: 360 },
      ],
    };
    adjustments[buildAdjustmentKey(m, 'emp-03')] = {
      allowances: [
        { id: `alw-${m}-03-1`, label: 'Medical Allowance', amount: 350 },
        { id: `alw-${m}-03-2`, label: 'Design Tools Stipend', amount: 150 },
      ],
      manualDeductions: [
        { id: `ded-${m}-03-1`, label: 'Income Tax', amount: 240 },
      ],
    };
    adjustments[buildAdjustmentKey(m, 'emp-04')] = {
      allowances: [
        { id: `alw-${m}-04-1`, label: 'Transport Allowance', amount: 300 },
      ],
      manualDeductions: [
        { id: `ded-${m}-04-1`, label: 'Income Tax', amount: 190 },
      ],
    };
    adjustments[buildAdjustmentKey(m, 'emp-05')] = {
      allowances: [
        { id: `alw-${m}-05-1`, label: 'Medical Allowance', amount: 350 },
        { id: `alw-${m}-05-2`, label: 'Performance Bonus', amount: 500 },
      ],
      manualDeductions: [
        { id: `ded-${m}-05-1`, label: 'Income Tax', amount: 220 },
      ],
    };
    adjustments[buildAdjustmentKey(m, 'emp-06')] = {
      allowances: [
        { id: `alw-${m}-06-1`, label: 'Client Travel Allowance', amount: 275 },
      ],
      manualDeductions: [],
    };
    adjustments[buildAdjustmentKey(m, 'emp-07')] = {
      allowances: [
        { id: `alw-${m}-07-1`, label: 'Medical Allowance', amount: 300 },
      ],
      manualDeductions: [],
    };
  }

  const paidTimestamp = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    1,
    10,
    0,
    0
  ).toISOString();

  const slipStatuses: Record<
    string,
    { status: PayrollSlipStatus; paidAt?: string }
  > = {
    [buildPayslipId(prevMonth, 'emp-01')]: {
      status: 'Paid',
      paidAt: paidTimestamp,
    },
    [buildPayslipId(prevMonth, 'emp-02')]: {
      status: 'Paid',
      paidAt: paidTimestamp,
    },
    [buildPayslipId(prevMonth, 'emp-03')]: {
      status: 'Approved',
    },
    [buildPayslipId(prevMonth, 'emp-04')]: {
      status: 'Paid',
      paidAt: paidTimestamp,
    },
    [buildPayslipId(prevMonth, 'emp-05')]: {
      status: 'Paid',
      paidAt: paidTimestamp,
    },
    [buildPayslipId(prevMonth, 'emp-06')]: {
      status: 'Approved',
    },
    [buildPayslipId(prevMonth, 'emp-07')]: {
      status: 'Paid',
      paidAt: paidTimestamp,
    },
    [buildPayslipId(currentMonth, 'emp-01')]: { status: 'Approved' },
    [buildPayslipId(currentMonth, 'emp-02')]: { status: 'Draft' },
    [buildPayslipId(currentMonth, 'emp-03')]: { status: 'Draft' },
    [buildPayslipId(currentMonth, 'emp-04')]: { status: 'Approved' },
    [buildPayslipId(currentMonth, 'emp-05')]: { status: 'Draft' },
    [buildPayslipId(currentMonth, 'emp-06')]: { status: 'Draft' },
    [buildPayslipId(currentMonth, 'emp-07')]: { status: 'Draft' },
  };

  const generatedAt = referenceDate.toISOString();
  const prevRun = computeMonthlyPayrollRun({
    employees,
    month: prevMonth,
    attendanceRecords,
    leaveRequests,
    settings: DEFAULT_PAYROLL_SETTINGS,
    adjustmentsByKey: adjustments,
    slipStatuses,
    generatedAt,
  });
  const currentRun = computeMonthlyPayrollRun({
    employees,
    month: currentMonth,
    attendanceRecords,
    leaveRequests,
    settings: DEFAULT_PAYROLL_SETTINGS,
    adjustmentsByKey: adjustments,
    slipStatuses,
    generatedAt,
  });

  return {
    settings: DEFAULT_PAYROLL_SETTINGS,
    runs: {
      [prevMonth]: prevRun,
      [currentMonth]: currentRun,
    },
    adjustments,
    slipStatuses,
  };
}
