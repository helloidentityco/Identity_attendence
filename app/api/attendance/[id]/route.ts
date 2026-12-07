import { eq } from 'drizzle-orm';
import { attendanceLogs, db } from '@/db';
import {
  isValidHHMM,
  isValidUuid,
  mapDbAttendanceToUi,
  mapUiAttendanceStatusToDb,
  toKarachiTimestamp,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';
import { timeToMinutes } from '@/lib/timeUtils';
import { AttendanceStatus } from '@/types';

export const dynamic = 'force-dynamic';

const ALLOWED_STATUSES: AttendanceStatus[] = [
  'On Time',
  'Late',
  'Absent',
  'Paid Leave',
  'Unpaid Leave',
];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // Strictly Admin-only: employees can never edit attendance records
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const adminUser = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid attendance record identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(attendanceLogs)
      .where(eq(attendanceLogs.id, id))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Attendance record not found.' }, 404);
    }

    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      checkInTime?: unknown;
      checkOutTime?: unknown;
      notes?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    let nextDbStatus = existing.status;
    if (body.status !== undefined) {
      if (
        typeof body.status !== 'string' ||
        !ALLOWED_STATUSES.includes(body.status as AttendanceStatus)
      ) {
        return jsonNoStore({ error: 'Invalid attendance status.' }, 400);
      }
      nextDbStatus = mapUiAttendanceStatusToDb(body.status as AttendanceStatus);
    }

    let nextCheckInAt = existing.checkInAt;
    let nextCheckOutAt = existing.checkOutAt;
    let nextLateMinutes = existing.lateMinutes;

    if (
      nextDbStatus === 'absent' ||
      nextDbStatus === 'paid_leave' ||
      nextDbStatus === 'unpaid_leave'
    ) {
      nextCheckInAt = null;
      nextCheckOutAt = null;
      nextLateMinutes = 0;
    } else {
      let checkInStr: string | null = null;
      if (body.checkInTime === null || body.checkInTime === '') {
        nextCheckInAt = null;
      } else if (typeof body.checkInTime === 'string') {
        const trimmed = body.checkInTime.trim();
        if (!isValidHHMM(trimmed)) {
          return jsonNoStore(
            { error: 'checkInTime must use 24-hour HH:mm format.' },
            400
          );
        }
        checkInStr = trimmed;
        nextCheckInAt = toKarachiTimestamp(existing.attendanceDate, trimmed);
      }

      if (body.checkOutTime === null || body.checkOutTime === '') {
        nextCheckOutAt = null;
      } else if (typeof body.checkOutTime === 'string') {
        const trimmed = body.checkOutTime.trim();
        if (!isValidHHMM(trimmed)) {
          return jsonNoStore(
            { error: 'checkOutTime must use 24-hour HH:mm format.' },
            400
          );
        }
        nextCheckOutAt = toKarachiTimestamp(existing.attendanceDate, trimmed);
      }

      if (nextCheckInAt && nextCheckOutAt && nextCheckOutAt < nextCheckInAt) {
        return jsonNoStore(
          { error: 'Check-out time must be later than or equal to check-in time.' },
          400
        );
      }

      if (nextDbStatus === 'late') {
        if (checkInStr) {
          nextLateMinutes = Math.max(
            0,
            timeToMinutes(checkInStr) - timeToMinutes(existing.scheduledStart)
          );
        }
      } else {
        nextLateMinutes = 0;
      }
    }

    const nextNotes =
      body.notes === undefined
        ? existing.notes
        : typeof body.notes === 'string' && body.notes.trim()
          ? body.notes.trim()
          : null;

    const [updated] = await db
      .update(attendanceLogs)
      .set({
        status: nextDbStatus,
        checkInAt: nextCheckInAt,
        checkOutAt: nextCheckOutAt,
        lateMinutes: nextLateMinutes,
        notes: nextNotes,
        markedBy: 'admin',
        markedByUserId: adminUser.id,
        updatedAt: new Date(),
      })
      .where(eq(attendanceLogs.id, id))
      .returning();

    return jsonNoStore({ record: mapDbAttendanceToUi(updated) }, 200);
  } catch (err) {
    console.error('[PATCH /api/attendance/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update attendance record: ${err.message}`
            : 'Failed to update attendance record.',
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
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid attendance record identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(attendanceLogs)
      .where(eq(attendanceLogs.id, id))
      .returning({ id: attendanceLogs.id });

    if (!deleted) {
      return jsonNoStore({ error: 'Attendance record not found.' }, 404);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id }, 200);
  } catch (err) {
    console.error('[DELETE /api/attendance/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete attendance record: ${err.message}`
            : 'Failed to delete attendance record.',
      },
      500
    );
  }
}
