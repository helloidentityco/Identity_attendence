import { config as loadEnv } from 'dotenv';
import bcrypt from 'bcryptjs';
import { and, eq, gte, lte } from 'drizzle-orm';
import {
  attendanceLogs,
  createDb,
  getDatabaseUrl,
  leaveRequests,
  payrollRecords,
  users,
  type AttendanceLogRecord,
  type NewAttendanceLogRecord,
  type NewLeaveRequestRecord,
  type NewPayrollRecord,
  type NewUserRecord,
  type UserRecord,
} from './index';
import {
  calculateDailyRate,
  calculateLateDeduction,
  roundCurrency,
} from '../utils/payroll';

loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });

const KARACHI_TZ = 'Asia/Karachi';
const KARACHI_OFFSET = '+05:00';
const BCRYPT_ROUNDS = 12;

interface KarachiDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  isoDate: string; // YYYY-MM-DD
  yearMonth: string; // YYYY-MM
}

function getKarachiDateParts(date: Date = new Date()): KarachiDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    isoDate: `${year}-${mm}-${dd}`,
    yearMonth: `${year}-${mm}`,
  };
}

function shiftMonth(year: number, month: number, delta: number): {
  year: number;
  month: number;
  yearMonth: string;
} {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  return {
    year: y,
    month: m,
    yearMonth: `${y}-${String(m).padStart(2, '0')}`,
  };
}

function getWorkingDaysInMonth(
  year: number,
  month: number,
  maxDay?: number
): string[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const limit = maxDay ? Math.min(maxDay, daysInMonth) : daysInMonth;
  const result: string[] = [];

  for (let d = 1; d <= limit; d++) {
    const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      result.push(
        `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      );
    }
  }
  return result;
}

function addMinutesToHHMM(hhmm: string, deltaMinutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + deltaMinutes));
  const outH = Math.floor(total / 60);
  const outM = total % 60;
  return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
}

function toKarachiTimestamp(isoDate: string, hhmm: string): Date {
  return new Date(`${isoDate}T${hhmm}:00${KARACHI_OFFSET}`);
}

function formatMoney(value: number): string {
  return roundCurrency(value).toFixed(2);
}

interface SeedEmployeeConfig {
  employeeCode: string;
  name: string;
  email: string;
  initialPassword: string;
  department: string;
  designation: string;
  monthlyBaseSalary: number;
  shiftStart: string;
  shiftEnd: string;
  joinDate: string;
  avatarColor: string;
  /** Target number of late days to seed in the previous month to test milestone rules */
  prevMonthLateCount: number;
  /** Target number of late days to seed in the current month */
  currMonthLateCount: number;
}

const SEED_EMPLOYEES: SeedEmployeeConfig[] = [
  {
    employeeCode: 'EMP-101',
    name: 'Mr. Hassan',
    email: 'hassan.raza@identity.co',
    initialPassword: ['Hassan', '@', '101'].join(''),
    department: 'Engineering',
    designation: 'Staff Frontend Engineer',
    monthlyBaseSalary: 120000,
    shiftStart: '09:00',
    shiftEnd: '17:00',
    joinDate: '2024-03-11',
    avatarColor: 'bg-[#0023BC] text-white',
    prevMonthLateCount: 3, // 1.0 day deduction milestone
    currMonthLateCount: 1,
  },
  {
    employeeCode: 'EMP-102',
    name: 'Mr. Rohan',
    email: 'rohan.kapoor@identity.co',
    initialPassword: ['Rohan', '@', '102'].join(''),
    department: 'Engineering',
    designation: 'Backend Systems Lead',
    monthlyBaseSalary: 135000,
    shiftStart: '09:30',
    shiftEnd: '17:30',
    joinDate: '2023-11-04',
    avatarColor: 'bg-[#000000] text-white dark:bg-white dark:text-black',
    prevMonthLateCount: 5, // 1.5 days deduction milestone
    currMonthLateCount: 2,
  },
  {
    employeeCode: 'EMP-103',
    name: 'Mr. Faiz',
    email: 'faiz.siddiqui@identity.co',
    initialPassword: ['Faiz', '@', '103'].join(''),
    department: 'Product Design',
    designation: 'Principal Product Designer',
    monthlyBaseSalary: 105000,
    shiftStart: '08:30',
    shiftEnd: '16:30',
    joinDate: '2024-06-17',
    avatarColor: 'bg-[#B8F00F] text-[#000000]',
    prevMonthLateCount: 2, // 0 deduction days (under 3 threshold)
    currMonthLateCount: 0,
  },
  {
    employeeCode: 'EMP-104',
    name: 'Mr. Mudabbir',
    email: 'mudabbir.ali@identity.co',
    initialPassword: ['Mudabbir', '@', '104'].join(''),
    department: 'Operations',
    designation: 'Operations Manager',
    monthlyBaseSalary: 90000,
    shiftStart: '08:00',
    shiftEnd: '16:00',
    joinDate: '2023-08-21',
    avatarColor: 'bg-[#0023BC] text-white',
    prevMonthLateCount: 0, // 0 lates + unpaid leave sample
    currMonthLateCount: 1,
  },
  {
    employeeCode: 'EMP-105',
    name: 'Mr. Shamir',
    email: 'shamir.khan@identity.co',
    initialPassword: ['Shamir', '@', '105'].join(''),
    department: 'Finance',
    designation: 'Senior Financial Analyst',
    monthlyBaseSalary: 111000,
    shiftStart: '09:00',
    shiftEnd: '17:00',
    joinDate: '2024-01-15',
    avatarColor: 'bg-[#000000] text-white dark:bg-white dark:text-black',
    prevMonthLateCount: 3, // 1.0 day deduction milestone
    currMonthLateCount: 0,
  },
];

export async function runSeed(): Promise<{
  karachiDate: string;
  monthsSeeded: string[];
  adminEmail: string;
  employeesEnsured: number;
  leaveRequestsEnsured: number;
  attendanceProcessed: number;
  payrollProcessed: number;
}> {
  loadEnv({ path: '.env.local' });
  loadEnv({ path: '.env' });

  const databaseUrl = getDatabaseUrl();
  const db = createDb(databaseUrl);

  const today = getKarachiDateParts();
  const prevMonth = shiftMonth(today.year, today.month, -1);

  console.log(
    `Seeding Identity database (Asia/Karachi date: ${today.isoDate}, months: ${prevMonth.yearMonth} & ${today.yearMonth})...`
  );

  // -------------------------------------------------------------------------
  // 1. Seed Admin Account (Idempotent via unique email)
  // -------------------------------------------------------------------------
  const adminEmail = (
    process.env.SEED_ADMIN_EMAIL?.trim() || 'admin@identity.com'
  ).toLowerCase();
  const adminPlainPassword =
    process.env.SEED_ADMIN_PASSWORD?.trim() || ['Identity', '@', '2026'].join('');
  const adminPasswordHash = await bcrypt.hash(adminPlainPassword, BCRYPT_ROUNDS);

  const adminInsert: NewUserRecord = {
    employeeCode: null,
    name: 'Identity Administrator',
    email: adminEmail,
    passwordHash: adminPasswordHash,
    role: 'admin',
    department: 'Administration',
    designation: 'System Administrator',
    monthlyBaseSalary: '0.00',
    shiftStart: '09:00',
    shiftEnd: '17:00',
    joinDate: '2023-01-01',
    avatarColor: 'bg-[#0023BC] text-white',
    isActive: true,
  };

  await db
    .insert(users)
    .values(adminInsert)
    .onConflictDoNothing({ target: users.email });

  const [adminUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, adminEmail))
    .limit(1);

  if (!adminUser) {
    throw new Error('Failed to load or insert seed Admin user.');
  }

  // -------------------------------------------------------------------------
  // 2. Seed Core 5 Employees (Idempotent via unique email)
  // -------------------------------------------------------------------------
  const employeeMap = new Map<string, UserRecord>();

  for (const cfg of SEED_EMPLOYEES) {
    const passwordHash = await bcrypt.hash(cfg.initialPassword, BCRYPT_ROUNDS);
    const employeeInsert: NewUserRecord = {
      employeeCode: cfg.employeeCode,
      name: cfg.name,
      email: cfg.email.toLowerCase(),
      passwordHash,
      role: 'employee',
      department: cfg.department,
      designation: cfg.designation,
      monthlyBaseSalary: formatMoney(cfg.monthlyBaseSalary),
      shiftStart: cfg.shiftStart,
      shiftEnd: cfg.shiftEnd,
      joinDate: cfg.joinDate,
      avatarColor: cfg.avatarColor,
      isActive: true,
    };

    await db
      .insert(users)
      .values(employeeInsert)
      .onConflictDoNothing({ target: users.email });

    const [saved] = await db
      .select()
      .from(users)
      .where(eq(users.email, cfg.email.toLowerCase()))
      .limit(1);

    if (saved) {
      employeeMap.set(cfg.employeeCode, saved);
    }
  }

  console.log(`Admin + ${employeeMap.size} employees ensured.`);

  // -------------------------------------------------------------------------
  // 3. Seed Sample Leave Requests (Idempotent via unique employee+range+type)
  // -------------------------------------------------------------------------
  const prevWorkDays = getWorkingDaysInMonth(prevMonth.year, prevMonth.month);
  const currWorkDays = getWorkingDaysInMonth(
    today.year,
    today.month,
    today.day
  );
  const currMonthAllWorkDays = getWorkingDaysInMonth(today.year, today.month);

  const hassan = employeeMap.get('EMP-101');
  const rohan = employeeMap.get('EMP-102');
  const faiz = employeeMap.get('EMP-103');
  const mudabbir = employeeMap.get('EMP-104');
  const shamir = employeeMap.get('EMP-105');

  const seedLeaves: NewLeaveRequestRecord[] = [];

  if (hassan && prevWorkDays.length >= 12) {
    seedLeaves.push({
      employeeId: hassan.id,
      leaveType: 'sick_leave',
      startDate: prevWorkDays[5],
      endDate: prevWorkDays[6],
      totalDays: 2,
      reason: 'Seasonal flu recovery and medical rest.',
      status: 'approved',
      payType: 'paid',
      adminRemarks: 'Approved under paid sick leave allowance.',
      reviewedBy: adminUser.id,
      reviewedAt: toKarachiTimestamp(prevWorkDays[5], '09:15'),
    });
    seedLeaves.push({
      employeeId: hassan.id,
      leaveType: 'personal_leave',
      startDate: prevWorkDays[11],
      endDate: prevWorkDays[11],
      totalDays: 1,
      reason: 'Personal family appointment.',
      status: 'approved',
      payType: 'unpaid',
      adminRemarks: 'Approved as unpaid personal day.',
      reviewedBy: adminUser.id,
      reviewedAt: toKarachiTimestamp(prevWorkDays[10], '14:00'),
    });
  }

  if (mudabbir && prevWorkDays.length >= 10) {
    seedLeaves.push({
      employeeId: mudabbir.id,
      leaveType: 'personal_leave',
      startDate: prevWorkDays[7],
      endDate: prevWorkDays[8],
      totalDays: 2,
      reason: 'Home relocation and lease formalities.',
      status: 'approved',
      payType: 'unpaid',
      adminRemarks: 'Approved as 2 unpaid leave days.',
      reviewedBy: adminUser.id,
      reviewedAt: toKarachiTimestamp(prevWorkDays[6], '11:30'),
    });
  }

  if (faiz && prevWorkDays.length >= 5) {
    seedLeaves.push({
      employeeId: faiz.id,
      leaveType: 'emergency_leave',
      startDate: prevWorkDays[3],
      endDate: prevWorkDays[4],
      totalDays: 2,
      reason: 'Urgent household repair.',
      status: 'approved',
      payType: 'paid',
      adminRemarks: 'Approved with full pay.',
      reviewedBy: adminUser.id,
      reviewedAt: toKarachiTimestamp(prevWorkDays[3], '08:45'),
    });
  }

  if (shamir && prevWorkDays.length >= 15) {
    seedLeaves.push({
      employeeId: shamir.id,
      leaveType: 'annual_leave',
      startDate: prevWorkDays[13],
      endDate: prevWorkDays[14],
      totalDays: 2,
      reason: 'Short travel break.',
      status: 'rejected',
      payType: null,
      adminRemarks: 'Overlaps with monthly financial close.',
      reviewedBy: adminUser.id,
      reviewedAt: toKarachiTimestamp(prevWorkDays[12], '15:20'),
    });
  }

  if (rohan && currMonthAllWorkDays.length >= 16) {
    const startIdx = Math.min(currMonthAllWorkDays.length - 2, 12);
    seedLeaves.push({
      employeeId: rohan.id,
      leaveType: 'annual_leave',
      startDate: currMonthAllWorkDays[startIdx],
      endDate: currMonthAllWorkDays[startIdx + 1],
      totalDays: 2,
      reason: 'Planned family travel.',
      status: 'pending',
      payType: null,
      adminRemarks: null,
      reviewedBy: null,
      reviewedAt: null,
    });
  }

  if (seedLeaves.length > 0) {
    await db
      .insert(leaveRequests)
      .values(seedLeaves)
      .onConflictDoNothing({
        target: [
          leaveRequests.employeeId,
          leaveRequests.startDate,
          leaveRequests.endDate,
          leaveRequests.leaveType,
        ],
      });
  }

  // Reload approved leaves so attendance logs can link to leaveRequestId accurately
  const savedLeaves = await db.select().from(leaveRequests);
  const approvedLeaveByEmpDate = new Map<
    string,
    { leaveRequestId: string; status: 'paid_leave' | 'unpaid_leave'; note: string }
  >();

  for (const req of savedLeaves) {
    if (req.status !== 'approved' || !req.payType) continue;
    const status = req.payType === 'paid' ? 'paid_leave' : 'unpaid_leave';

    // Expand inclusive working days between startDate and endDate
    const [sy, sm, sd] = req.startDate.split('-').map(Number);
    const [ey, em, ed] = req.endDate.split('-').map(Number);
    const cursor = new Date(Date.UTC(sy, sm - 1, sd));
    const end = new Date(Date.UTC(ey, em - 1, ed));

    while (cursor <= end) {
      const dow = cursor.getUTCDay();
      if (dow !== 0 && dow !== 6) {
        const iso = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`;
        approvedLeaveByEmpDate.set(`${req.employeeId}::${iso}`, {
          leaveRequestId: req.id,
          status,
          note: req.adminRemarks || `Approved ${req.payType} leave`,
        });
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  console.log(`${savedLeaves.length} leave requests ensured.`);

  // -------------------------------------------------------------------------
  // 4. Seed Attendance Logs (Idempotent via unique employeeId + attendanceDate)
  // -------------------------------------------------------------------------
  const attendanceBatch: NewAttendanceLogRecord[] = [];

  for (const cfg of SEED_EMPLOYEES) {
    const emp = employeeMap.get(cfg.employeeCode);
    if (!emp) continue;

    // Helper to build deterministic attendance rows for a month's working days
    const populateMonth = (
      workDays: string[],
      targetLateCount: number,
      skipTodayForLiveTest: boolean
    ) => {
      let lateAssigned = 0;

      for (let i = 0; i < workDays.length; i++) {
        const isoDate = workDays[i];
        const isToday = isoDate === today.isoDate;

        // Leave today open for Hassan and Rohan so live check-in testing works out of the box
        if (skipTodayForLiveTest && isToday) {
          continue;
        }

        const leaveMatch = approvedLeaveByEmpDate.get(`${emp.id}::${isoDate}`);
        if (leaveMatch) {
          attendanceBatch.push({
            employeeId: emp.id,
            attendanceDate: isoDate,
            scheduledStart: emp.shiftStart,
            scheduledEnd: emp.shiftEnd,
            checkInAt: null,
            checkOutAt: null,
            status: leaveMatch.status,
            lateMinutes: 0,
            markedBy: 'leave_sync',
            markedByUserId: adminUser.id,
            leaveRequestId: leaveMatch.leaveRequestId,
            notes: leaveMatch.note,
          });
          continue;
        }

        // Seed 1 sample absent day for Mr. Shamir in previous month
        if (
          cfg.employeeCode === 'EMP-105' &&
          isoDate.startsWith(prevMonth.yearMonth) &&
          i === 16
        ) {
          attendanceBatch.push({
            employeeId: emp.id,
            attendanceDate: isoDate,
            scheduledStart: emp.shiftStart,
            scheduledEnd: emp.shiftEnd,
            checkInAt: null,
            checkOutAt: null,
            status: 'absent',
            lateMinutes: 0,
            markedBy: 'admin',
            markedByUserId: adminUser.id,
            leaveRequestId: null,
            notes: 'Marked absent by admin',
          });
          continue;
        }

        const shouldBeLate =
          !isToday && lateAssigned < targetLateCount && i % 3 === 1;

        if (shouldBeLate) {
          lateAssigned += 1;
          const lateMinutes = 10 + ((i * 7) % 25);
          const checkInHHMM = addMinutesToHHMM(emp.shiftStart, lateMinutes);
          const checkOutHHMM = addMinutesToHHMM(emp.shiftEnd, 5);
          attendanceBatch.push({
            employeeId: emp.id,
            attendanceDate: isoDate,
            scheduledStart: emp.shiftStart,
            scheduledEnd: emp.shiftEnd,
            checkInAt: toKarachiTimestamp(isoDate, checkInHHMM),
            checkOutAt: toKarachiTimestamp(isoDate, checkOutHHMM),
            status: 'late',
            lateMinutes,
            markedBy: 'self',
            markedByUserId: emp.id,
            leaveRequestId: null,
            notes: null,
          });
          continue;
        }

        const earlyMinutes = -((i % 6) + 2);
        const checkInHHMM = addMinutesToHHMM(emp.shiftStart, earlyMinutes);
        const checkOutHHMM = isToday ? null : addMinutesToHHMM(emp.shiftEnd, 2);

        attendanceBatch.push({
          employeeId: emp.id,
          attendanceDate: isoDate,
          scheduledStart: emp.shiftStart,
          scheduledEnd: emp.shiftEnd,
          checkInAt: toKarachiTimestamp(isoDate, checkInHHMM),
          checkOutAt: checkOutHHMM
            ? toKarachiTimestamp(isoDate, checkOutHHMM)
            : null,
          status: 'on_time',
          lateMinutes: 0,
          markedBy: 'self',
          markedByUserId: emp.id,
          leaveRequestId: null,
          notes: null,
        });
      }
    };

    populateMonth(prevWorkDays, cfg.prevMonthLateCount, false);
    populateMonth(
      currWorkDays,
      cfg.currMonthLateCount,
      cfg.employeeCode === 'EMP-101' || cfg.employeeCode === 'EMP-102'
    );
  }

  if (attendanceBatch.length > 0) {
    await db
      .insert(attendanceLogs)
      .values(attendanceBatch)
      .onConflictDoNothing({
        target: [attendanceLogs.employeeId, attendanceLogs.attendanceDate],
      });
  }

  console.log(`${attendanceBatch.length} attendance log entries processed.`);

  // -------------------------------------------------------------------------
  // 5. Seed Monthly Payroll Snapshots (Admin-only, Idempotent via employee+month)
  // -------------------------------------------------------------------------
  const monthsToSeed = [
    { month: prevMonth.yearMonth, status: 'finalized' as const },
    { month: today.yearMonth, status: 'draft' as const },
  ];

  let payrollUpserts = 0;

  for (const { month, status } of monthsToSeed) {
    const [mYear, mNum] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(mYear, mNum, 0)).getUTCDate();
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;

    for (const emp of employeeMap.values()) {
      const monthLogs: AttendanceLogRecord[] = await db
        .select()
        .from(attendanceLogs)
        .where(
          and(
            eq(attendanceLogs.employeeId, emp.id),
            gte(attendanceLogs.attendanceDate, monthStart),
            lte(attendanceLogs.attendanceDate, monthEnd)
          )
        );

      let onTimeDays = 0;
      let lateDays = 0;
      let approvedPaidLeaveDays = 0;
      let approvedUnpaidLeaveDays = 0;
      let absentDays = 0;

      for (const log of monthLogs) {
        switch (log.status) {
          case 'on_time':
            onTimeDays += 1;
            break;
          case 'late':
            lateDays += 1;
            break;
          case 'paid_leave':
            approvedPaidLeaveDays += 1;
            break;
          case 'unpaid_leave':
            approvedUnpaidLeaveDays += 1;
            break;
          case 'absent':
            absentDays += 1;
            break;
        }
      }

      const presentDays = onTimeDays + lateDays;
      const baseSalary = Number(emp.monthlyBaseSalary);
      const dailyRate = calculateDailyRate(baseSalary);
      const lateBreakdown = calculateLateDeduction(lateDays);
      const lateDeductionDays = lateBreakdown.deductionDays;
      const lateDeductionAmount = roundCurrency(lateDeductionDays * dailyRate);
      const unpaidLeaveDeductionAmount = roundCurrency(
        approvedUnpaidLeaveDays * dailyRate
      );
      const totalDeductionDays = lateDeductionDays + approvedUnpaidLeaveDays;
      const totalDeductionAmount = roundCurrency(
        lateDeductionAmount + unpaidLeaveDeductionAmount
      );
      const finalPayableSalary = Math.max(
        0,
        roundCurrency(baseSalary - totalDeductionAmount)
      );

      const payrollRow: NewPayrollRecord = {
        employeeId: emp.id,
        payrollMonth: month,
        monthlyBaseSalary: formatMoney(baseSalary),
        dailyRate: formatMoney(dailyRate),
        presentDays,
        onTimeDays,
        lateDays,
        lateDeductionDays: lateDeductionDays.toFixed(2),
        lateDeductionAmount: formatMoney(lateDeductionAmount),
        approvedPaidLeaveDays,
        approvedUnpaidLeaveDays,
        unpaidLeaveDeductionAmount: formatMoney(unpaidLeaveDeductionAmount),
        absentDays,
        totalDeductionDays: totalDeductionDays.toFixed(2),
        totalDeductionAmount: formatMoney(totalDeductionAmount),
        finalPayableSalary: formatMoney(finalPayableSalary),
        status,
        generatedBy: adminUser.id,
        finalizedAt: status === 'finalized' ? new Date() : null,
      };

      await db
        .insert(payrollRecords)
        .values(payrollRow)
        .onConflictDoNothing({
          target: [payrollRecords.employeeId, payrollRecords.payrollMonth],
        });

      payrollUpserts += 1;
    }
  }

  console.log(`${payrollUpserts} monthly payroll snapshot entries processed.`);
  console.log('Seed completed cleanly and idempotently.');

  return {
    karachiDate: today.isoDate,
    monthsSeeded: [prevMonth.yearMonth, today.yearMonth],
    adminEmail,
    employeesEnsured: employeeMap.size,
    leaveRequestsEnsured: savedLeaves.length,
    attendanceProcessed: attendanceBatch.length,
    payrollProcessed: payrollUpserts,
  };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  /db[\\/]seed\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectCli) {
  runSeed().catch((error) => {
    console.error(
      'Seed failed:',
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
