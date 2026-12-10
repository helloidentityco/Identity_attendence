import { NextRequest } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db, qrAttendanceTokens } from '@/db';
import {
  getEmployeeTodayAttendanceAction,
  performCheckIn,
  performCheckOut,
} from '@/lib/attendanceService';
import {
  evaluateOfficeGeofence,
  validateCoordinates,
} from '@/lib/geofence';
import { jsonNoStore, requireSession } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireSession(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    if (actor.role !== 'employee') {
      return jsonNoStore(
        {
          marked: false,
          code: 'EMPLOYEE_ONLY',
          message: 'Only employee accounts can mark geofenced attendance.',
        },
        403
      );
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      latitude?: unknown;
      longitude?: unknown;
      accuracyMeters?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore(
        {
          marked: false,
          code: 'INVALID_PAYLOAD',
          message: 'Invalid request payload.',
        },
        400
      );
    }

    const action = body.action;
    if (action !== 'check_in' && action !== 'check_out') {
      return jsonNoStore(
        {
          marked: false,
          code: 'INVALID_ACTION',
          message: 'Action must be "check_in" or "check_out".',
        },
        400
      );
    }

    const coordCheck = validateCoordinates(body.latitude, body.longitude);
    if (!coordCheck.valid) {
      return jsonNoStore(
        {
          marked: false,
          code: 'INVALID_COORDINATES',
          message: coordCheck.reason,
        },
        400
      );
    }

    const eligibleAction = await getEmployeeTodayAttendanceAction(actor.id);
    if (eligibleAction !== action) {
      const isHalfDay = eligibleAction === 'on_half_day';
      const eligibilityMessage = isHalfDay
        ? "You're on Half Day today."
        : eligibleAction === 'on_leave'
          ? 'Cannot mark attendance on an approved leave day.'
          : eligibleAction === 'already_completed'
            ? 'You have already completed check-in and check-out for today.'
            : action === 'check_in'
              ? 'You have already checked in for your active shift.'
              : 'You must check in before checking out.';

      return jsonNoStore(
        {
          marked: false,
          code: isHalfDay ? 'ON_HALF_DAY' : 'ACTION_NOT_ELIGIBLE',
          actionType: action,
          message: eligibilityMessage,
        },
        409
      );
    }

    const geofence = evaluateOfficeGeofence(
      coordCheck.latitude,
      coordCheck.longitude
    );

    if (!geofence.allowed) {
      return jsonNoStore(
        {
          marked: false,
          code: 'OUT_OF_RANGE',
          actionType: action,
          distanceMeters: geofence.distanceMeters,
          maxRadiusMeters: geofence.maxRadiusMeters,
          message: `Attendance rejected. You must be within ${geofence.maxRadiusMeters} meters of the office.`,
        },
        403
      );
    }

    const geoNote = `Verified via Direct GPS Geofence (${geofence.distanceMeters}m from office)`;
    const markResult =
      action === 'check_in'
        ? await performCheckIn({
            employeeId: actor.id,
            actorId: actor.id,
            actorRole: 'employee',
            notes: geoNote,
          })
        : await performCheckOut({
            employeeId: actor.id,
            actorRole: 'employee',
            notes: geoNote,
          });

    if (!markResult.ok) {
      return jsonNoStore(
        {
          marked: false,
          code: markResult.code,
          actionType: action,
          message: markResult.error,
        },
        markResult.status
      );
    }

    // Revoke any currently open unused QR tokens so displayed QR codes do not stay stale
    await db
      .update(qrAttendanceTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(qrAttendanceTokens.employeeId, actor.id),
          isNull(qrAttendanceTokens.usedAt),
          isNull(qrAttendanceTokens.revokedAt)
        )
      );

    return jsonNoStore(
      {
        marked: true,
        code: 'ATTENDANCE_MARKED',
        actionType: action,
        record: markResult.record,
        distanceMeters: geofence.distanceMeters,
        maxRadiusMeters: geofence.maxRadiusMeters,
        message:
          action === 'check_in'
            ? `Check-In marked via verified office location (${geofence.distanceMeters}m from office).`
            : `Check-Out marked via verified office location (${geofence.distanceMeters}m from office).`,
      },
      200
    );
  } catch (err) {
    console.error('[POST /api/attendance/geofence] Error:', err);
    return jsonNoStore(
      {
        marked: false,
        code: 'SERVER_ERROR',
        message:
          err instanceof Error
            ? `Failed to verify office location: ${err.message}`
            : 'Failed to verify office location.',
      },
      500
    );
  }
}
