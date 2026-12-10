import { and, eq, inArray, ne } from 'drizzle-orm';
import { attendanceLogs, db, leaveRequests, users } from '@/db';
import {
  expandLeaveDates,
  isValidUuid,
  mapDbLeaveToUi,
  mapDbLeaveTypeToUi,
  mapUiLeaveDecisionToDb,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin, requireHrAccess } from '@/lib/serverSession';
import { LeaveStatus } from '@/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid leave request identifier.' }, 400);
    }

    const body = (await request.json().catch(() => null)) as {
      decision?: unknown;
      reviewerNote?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const mappedDecision = mapUiLeaveDecisionToDb(
      body.decision as Exclude<LeaveStatus, 'Pending'>
    );
    if (!mappedDecision) {
      return jsonNoStore(
        {
          error:
            'Decision must be "Approved - Paid", "Approved - Unpaid", or "Rejected".',
        },
        400
      );
    }

    const [existing] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Leave request not found.' }, 404);
    }

    const cleanNote =
      typeof body.reviewerNote === 'string' && body.reviewerNote.trim()
        ? body.reviewerNote.trim()
        : existing.adminRemarks ?? null;

    const now = new Date();

    const [updated] = await db
      .update(leaveRequests)
      .set({
        status: mappedDecision.status,
        payType: mappedDecision.payType,
        adminRemarks: cleanNote,
        reviewedBy: adminUser.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(leaveRequests.id, id))
      .returning();

    const leaveDates = expandLeaveDates(updated.startDate, updated.endDate);

    if (mappedDecision.status === 'rejected') {
      // Remove leave-synced attendance entries linked to this request (or dates not covered by other approved leaves)
      const otherApproved = await db
        .select()
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.employeeId, updated.employeeId),
            eq(leaveRequests.status, 'approved'),
            ne(leaveRequests.id, updated.id)
          )
        );

      const otherApprovedDates = new Set<string>();
      for (const req of otherApproved) {
        for (const d of expandLeaveDates(req.startDate, req.endDate)) {
          otherApprovedDates.add(d);
        }
      }

      const removableDates = leaveDates.filter((d) => !otherApprovedDates.has(d));
      if (removableDates.length > 0) {
        await db
          .delete(attendanceLogs)
          .where(
            and(
              eq(attendanceLogs.employeeId, updated.employeeId),
              inArray(attendanceLogs.attendanceDate, removableDates),
              inArray(attendanceLogs.status, ['paid_leave', 'unpaid_leave'])
            )
          );
      }

      return jsonNoStore({
        leaveRequest: mapDbLeaveToUi(updated),
        attendanceSynced: removableDates.length,
      });
    }

    // Approved (Paid or Unpaid): upsert corresponding paid_leave / unpaid_leave rows in attendance_logs
    const [employee] = await db
      .select({ shiftStart: users.shiftStart, shiftEnd: users.shiftEnd })
      .from(users)
      .where(eq(users.id, updated.employeeId))
      .limit(1);

    const scheduledStart = employee?.shiftStart ?? '09:00';
    const scheduledEnd = employee?.shiftEnd ?? '17:00';
    const dbAttendanceStatus =
      mappedDecision.payType === 'paid' ? 'paid_leave' : 'unpaid_leave';
    const uiLeaveType = mapDbLeaveTypeToUi(updated.leaveType);
    const noteText =
      cleanNote || `${uiLeaveType} (${body.decision as string})`;

    for (const dateStr of leaveDates) {
      await db
        .insert(attendanceLogs)
        .values({
          employeeId: updated.employeeId,
          attendanceDate: dateStr,
          scheduledStart,
          scheduledEnd,
          checkInAt: null,
          checkOutAt: null,
          status: dbAttendanceStatus,
          lateMinutes: 0,
          markedBy: 'leave_sync',
          markedByUserId: adminUser.id,
          leaveRequestId: updated.id,
          leaveType: updated.leaveType,
          notes: noteText,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [attendanceLogs.employeeId, attendanceLogs.attendanceDate],
          set: {
            checkInAt: null,
            checkOutAt: null,
            status: dbAttendanceStatus,
            lateMinutes: 0,
            markedBy: 'leave_sync',
            markedByUserId: adminUser.id,
            leaveRequestId: updated.id,
            leaveType: updated.leaveType,
            notes: noteText,
            updatedAt: now,
          },
        });
    }

    return jsonNoStore({
      leaveRequest: mapDbLeaveToUi(updated),
      attendanceSynced: leaveDates.length,
    });
  } catch (err) {
    console.error('[PATCH /api/leaves/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update leave request: ${err.message}`
            : 'Failed to update leave request.',
      },
      500
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireHrAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid leave request identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Leave request not found.' }, 404);
    }

    if (actor.role === 'employee') {
      if (existing.employeeId !== actor.id) {
        return jsonNoStore(
          { error: 'Forbidden: you can only withdraw your own leave requests.' },
          403
        );
      }
      if (existing.status !== 'pending') {
        return jsonNoStore(
          { error: 'Only pending leave requests can be withdrawn.' },
          400
        );
      }
    }

    const [deleted] = await db
      .delete(leaveRequests)
      .where(eq(leaveRequests.id, id))
      .returning({ id: leaveRequests.id });

    return jsonNoStore({ ok: true, deletedId: deleted?.id ?? id });
  } catch (err) {
    console.error('[DELETE /api/leaves/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to withdraw leave request: ${err.message}`
            : 'Failed to withdraw leave request.',
      },
      500
    );
  }
}
