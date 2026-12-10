import { desc, eq } from 'drizzle-orm';
import {
  attendanceLogs,
  companyOffDays,
  db,
  leaveRequests,
  payrollRecords,
  users,
} from '@/db';
import {
  isValidYearMonth,
  mapDbAttendanceToUi,
  mapDbLeaveToUi,
  mapDbPayrollStatusToUi,
  mapDbPayrollToSerialized,
  mapDbUserToEmployee,
  mapUiPayrollStatusToDb,
} from '@/lib/dbMappers';
import {
  buildPayslipId,
  computeMonthlyPayrollRun,
  DEFAULT_PAYROLL_SETTINGS,
  EmployeeMonthlyAdjustments,
  PayrollSettings,
  PayrollSlipStatus,
  roundDays,
  roundMoney,
} from '@/lib/payrollEngine';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';
import { ensureAutoAbsentUpToDate } from '@/lib/autoAbsentService';

export const dynamic = 'force-dynamic';

function formatMoney2(value: number): string {
  return roundMoney(Math.max(0, value)).toFixed(2);
}

function formatDays2(value: number): string {
  return roundDays(Math.max(0, value)).toFixed(2);
}

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;

    await ensureAutoAbsentUpToDate();

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month')?.trim();

    if (monthParam && !isValidYearMonth(monthParam)) {
      return jsonNoStore(
        { error: 'Month query parameter must use YYYY-MM format.' },
        400
      );
    }

    const rows = monthParam
      ? await db
          .select()
          .from(payrollRecords)
          .where(eq(payrollRecords.payrollMonth, monthParam))
          .orderBy(desc(payrollRecords.payrollMonth), desc(payrollRecords.updatedAt))
      : await db
          .select()
          .from(payrollRecords)
          .orderBy(desc(payrollRecords.payrollMonth), desc(payrollRecords.updatedAt));

    return jsonNoStore({
      month: monthParam ?? null,
      records: rows.map(mapDbPayrollToSerialized),
    });
  } catch (err) {
    console.error('[GET /api/payroll] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to fetch payroll records: ${err.message}`
            : 'Failed to fetch payroll records.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const body = (await request.json().catch(() => null)) as {
      month?: unknown;
      settings?: PayrollSettings;
      adjustmentsByKey?: Record<string, EmployeeMonthlyAdjustments>;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const month = typeof body.month === 'string' ? body.month.trim() : '';
    if (!isValidYearMonth(month)) {
      return jsonNoStore(
        { error: 'Payroll month must use YYYY-MM format.' },
        400
      );
    }

    const settings: PayrollSettings = body.settings
      ? {
          ...DEFAULT_PAYROLL_SETTINGS,
          ...body.settings,
          latePenaltyPolicy: {
            ...DEFAULT_PAYROLL_SETTINGS.latePenaltyPolicy,
            ...(body.settings.latePenaltyPolicy ?? {}),
          },
          paidLeaveQuotas: {
            ...DEFAULT_PAYROLL_SETTINGS.paidLeaveQuotas,
            ...(body.settings.paidLeaveQuotas ?? {}),
          },
          holidays: Array.isArray(body.settings.holidays)
            ? body.settings.holidays
            : [],
        }
      : DEFAULT_PAYROLL_SETTINGS;

    const adjustmentsByKey =
      body.adjustmentsByKey && typeof body.adjustmentsByKey === 'object'
        ? body.adjustmentsByKey
        : {};

    const [
      employeeRows,
      attendanceRows,
      leaveRows,
      existingPayrollRows,
      offDayRows,
    ] = await Promise.all([
      db.select().from(users).where(eq(users.role, 'employee')),
      db.select().from(attendanceLogs),
      db.select().from(leaveRequests),
      db
        .select()
        .from(payrollRecords)
        .where(eq(payrollRecords.payrollMonth, month)),
      db.select({ offDate: companyOffDays.offDate }).from(companyOffDays),
    ]);

    const mergedSettings: PayrollSettings = {
      ...settings,
      holidays: Array.from(
        new Set([...settings.holidays, ...offDayRows.map((o) => o.offDate)])
      ),
    };

    const employeesUi = employeeRows.map((r) => mapDbUserToEmployee(r, true));
    const attendanceUi = attendanceRows.map(mapDbAttendanceToUi);
    const leavesUi = leaveRows.map(mapDbLeaveToUi);

    // Preserve existing persisted slip statuses in Neon when recalculating
    const existingStatusBySlipId: Record<
      string,
      { status: PayrollSlipStatus; paidAt?: string }
    > = {};
    for (const row of existingPayrollRows) {
      const slipId = buildPayslipId(row.payrollMonth, row.employeeId);
      const uiStatus = mapDbPayrollStatusToUi(row.status);
      existingStatusBySlipId[slipId] = {
        status: uiStatus,
        paidAt:
          uiStatus === 'Paid' && row.finalizedAt
            ? row.finalizedAt.toISOString()
            : undefined,
      };
    }

    const generatedAt = new Date().toISOString();
    const run = computeMonthlyPayrollRun({
      employees: employeesUi,
      month,
      attendanceRecords: attendanceUi,
      leaveRequests: leavesUi,
      settings: mergedSettings,
      adjustmentsByKey,
      slipStatuses: existingStatusBySlipId,
      generatedAt,
    });

    const now = new Date();
    const persistedRows = [];

    for (const slip of run.slips) {
      const dbStatus = mapUiPayrollStatusToDb(slip.status) ?? 'draft';
      const totalDeductionDays = roundDays(
        slip.lateDeductionDays +
          slip.unpaidLeaveDeductionDays +
          slip.halfDayDeductionDays
      );

      const values = {
        employeeId: slip.employeeId,
        payrollMonth: month,
        monthlyBaseSalary: formatMoney2(slip.baseSalary),
        dailyRate: formatMoney2(slip.dailyRate),
        presentDays: slip.presentDays,
        onTimeDays: slip.onTimeDays,
        lateDays: slip.lateDays,
        lateDeductionDays: formatDays2(slip.lateDeductionDays),
        lateDeductionAmount: formatMoney2(slip.lateDeductionAmount),
        approvedPaidLeaveDays: slip.paidLeaveDays,
        approvedUnpaidLeaveDays: slip.unpaidLeaveDays + slip.overQuotaLeaveDays,
        unpaidLeaveDeductionAmount: formatMoney2(
          slip.unpaidLeaveDeductionAmount
        ),
        absentDays: slip.absentDays,
        totalDeductionDays: formatDays2(totalDeductionDays),
        totalDeductionAmount: formatMoney2(slip.totalDeductions),
        finalPayableSalary: formatMoney2(slip.netPayableSalary),
        status: dbStatus,
        generatedBy: adminUser.id,
        finalizedAt:
          dbStatus === 'finalized' || dbStatus === 'paid'
            ? slip.paidAt
              ? new Date(slip.paidAt)
              : now
            : null,
        updatedAt: now,
      };

      const [saved] = await db
        .insert(payrollRecords)
        .values(values)
        .onConflictDoUpdate({
          target: [payrollRecords.employeeId, payrollRecords.payrollMonth],
          set: {
            monthlyBaseSalary: values.monthlyBaseSalary,
            dailyRate: values.dailyRate,
            presentDays: values.presentDays,
            onTimeDays: values.onTimeDays,
            lateDays: values.lateDays,
            lateDeductionDays: values.lateDeductionDays,
            lateDeductionAmount: values.lateDeductionAmount,
            approvedPaidLeaveDays: values.approvedPaidLeaveDays,
            approvedUnpaidLeaveDays: values.approvedUnpaidLeaveDays,
            unpaidLeaveDeductionAmount: values.unpaidLeaveDeductionAmount,
            absentDays: values.absentDays,
            totalDeductionDays: values.totalDeductionDays,
            totalDeductionAmount: values.totalDeductionAmount,
            finalPayableSalary: values.finalPayableSalary,
            generatedBy: adminUser.id,
            updatedAt: now,
          },
        })
        .returning();

      persistedRows.push(saved);
    }

    return jsonNoStore(
      {
        run,
        records: persistedRows.map(mapDbPayrollToSerialized),
      },
      200
    );
  } catch (err) {
    console.error('[POST /api/payroll] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to run payroll: ${err.message}`
            : 'Failed to run payroll.',
      },
      500
    );
  }
}
