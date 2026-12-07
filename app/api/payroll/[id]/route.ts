import { and, eq } from 'drizzle-orm';
import {
  attendanceLogs,
  db,
  leaveRequests,
  payrollRecords,
  users,
} from '@/db';
import {
  DbPayrollStatus,
  isValidUuid,
  mapDbAttendanceToUi,
  mapDbLeaveToUi,
  mapDbPayrollToSerialized,
  mapDbUserToEmployee,
  mapUiPayrollStatusToDb,
} from '@/lib/dbMappers';
import {
  computeEmployeePayrollSlip,
  DEFAULT_PAYROLL_SETTINGS,
  parsePayslipId,
  PayrollSlipStatus,
  roundDays,
  roundMoney,
} from '@/lib/payrollEngine';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

function resolveTargetDbStatus(raw: unknown): DbPayrollStatus | null {
  if (raw === 'draft' || raw === 'finalized' || raw === 'paid') {
    return raw;
  }
  return mapUiPayrollStatusToDb(raw as PayrollSlipStatus);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;

    const { id: rawId } = await context.params;
    const id = decodeURIComponent(rawId);

    if (isValidUuid(id)) {
      const [row] = await db
        .select()
        .from(payrollRecords)
        .where(eq(payrollRecords.id, id))
        .limit(1);

      if (!row) {
        return jsonNoStore({ error: 'Payroll record not found.' }, 404);
      }
      return jsonNoStore({ record: mapDbPayrollToSerialized(row) });
    }

    const parsed = parsePayslipId(id);
    if (!parsed || !isValidUuid(parsed.employeeId)) {
      return jsonNoStore({ error: 'Invalid payroll record identifier.' }, 400);
    }

    const [row] = await db
      .select()
      .from(payrollRecords)
      .where(
        and(
          eq(payrollRecords.employeeId, parsed.employeeId),
          eq(payrollRecords.payrollMonth, parsed.month)
        )
      )
      .limit(1);

    if (!row) {
      return jsonNoStore({ error: 'Payroll record not found.' }, 404);
    }

    return jsonNoStore({ record: mapDbPayrollToSerialized(row) });
  } catch (err) {
    console.error('[GET /api/payroll/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to fetch payroll record: ${err.message}`
            : 'Failed to fetch payroll record.',
      },
      500
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const { id: rawId } = await context.params;
    const id = decodeURIComponent(rawId);

    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const targetDbStatus = resolveTargetDbStatus(body.status);
    if (!targetDbStatus) {
      return jsonNoStore(
        {
          error:
            'Status must be "Draft"/"draft", "Approved"/"finalized", or "Paid"/"paid".',
        },
        400
      );
    }

    const now = new Date();
    const finalizedAt =
      targetDbStatus === 'finalized' || targetDbStatus === 'paid' ? now : null;

    // Case 1: Direct payroll_records UUID
    if (isValidUuid(id)) {
      const [updated] = await db
        .update(payrollRecords)
        .set({
          status: targetDbStatus,
          finalizedAt,
          updatedAt: now,
        })
        .where(eq(payrollRecords.id, id))
        .returning();

      if (!updated) {
        return jsonNoStore({ error: 'Payroll record not found.' }, 404);
      }

      return jsonNoStore({ record: mapDbPayrollToSerialized(updated) });
    }

    // Case 2: Payslip composite identifier `SLIP-YYYY-MM-<employeeUuid>`
    const parsed = parsePayslipId(id);
    if (!parsed || !isValidUuid(parsed.employeeId)) {
      return jsonNoStore({ error: 'Invalid payroll record identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(payrollRecords)
      .where(
        and(
          eq(payrollRecords.employeeId, parsed.employeeId),
          eq(payrollRecords.payrollMonth, parsed.month)
        )
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(payrollRecords)
        .set({
          status: targetDbStatus,
          finalizedAt,
          updatedAt: now,
        })
        .where(eq(payrollRecords.id, existing.id))
        .returning();

      return jsonNoStore({ record: mapDbPayrollToSerialized(updated) });
    }

    // No snapshot persisted yet for this employee + month -> compute & insert with requested status
    const [employeeRow] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, parsed.employeeId), eq(users.role, 'employee')))
      .limit(1);

    if (!employeeRow) {
      return jsonNoStore({ error: 'Employee not found for payslip.' }, 404);
    }

    const [attRows, leaveRows] = await Promise.all([
      db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.employeeId, employeeRow.id)),
      db
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.employeeId, employeeRow.id)),
    ]);

    const slip = computeEmployeePayrollSlip({
      employee: mapDbUserToEmployee(employeeRow, true),
      month: parsed.month,
      attendanceRecords: attRows.map(mapDbAttendanceToUi),
      leaveRequests: leaveRows.map(mapDbLeaveToUi),
      settings: DEFAULT_PAYROLL_SETTINGS,
    });

    const totalDeductionDays = roundDays(
      slip.lateDeductionDays +
        slip.unpaidLeaveDeductionDays +
        slip.halfDayDeductionDays
    );

    const [inserted] = await db
      .insert(payrollRecords)
      .values({
        employeeId: employeeRow.id,
        payrollMonth: parsed.month,
        monthlyBaseSalary: roundMoney(slip.baseSalary).toFixed(2),
        dailyRate: roundMoney(slip.dailyRate).toFixed(2),
        presentDays: slip.presentDays,
        onTimeDays: slip.onTimeDays,
        lateDays: slip.lateDays,
        lateDeductionDays: roundDays(slip.lateDeductionDays).toFixed(2),
        lateDeductionAmount: roundMoney(slip.lateDeductionAmount).toFixed(2),
        approvedPaidLeaveDays: slip.paidLeaveDays,
        approvedUnpaidLeaveDays: slip.unpaidLeaveDays + slip.overQuotaLeaveDays,
        unpaidLeaveDeductionAmount: roundMoney(
          slip.unpaidLeaveDeductionAmount
        ).toFixed(2),
        absentDays: slip.absentDays,
        totalDeductionDays: totalDeductionDays.toFixed(2),
        totalDeductionAmount: roundMoney(slip.totalDeductions).toFixed(2),
        finalPayableSalary: roundMoney(slip.netPayableSalary).toFixed(2),
        status: targetDbStatus,
        generatedBy: adminUser.id,
        finalizedAt,
        updatedAt: now,
      })
      .returning();

    return jsonNoStore({ record: mapDbPayrollToSerialized(inserted) }, 201);
  } catch (err) {
    console.error('[PATCH /api/payroll/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update payroll status: ${err.message}`
            : 'Failed to update payroll status.',
      },
      500
    );
  }
}
