import { NextRequest } from 'next/server';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db, qrAttendanceTokens, users } from '@/db';
import {
  getEmployeeTodayAttendanceAction,
  performCheckIn,
  performCheckOut,
} from '@/lib/attendanceService';
import {
  evaluateOfficeGeofence,
  validateCoordinates,
} from '@/lib/geofence';
import { hashQrToken } from '@/lib/qrToken';
import { jsonNoStore } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const rawToken = request.nextUrl.searchParams.get('token')?.trim() ?? '';
    if (!rawToken) {
      return jsonNoStore(
        {
          valid: false,
          code: 'INVALID_TOKEN',
          message: 'QR attendance token is missing or invalid.',
        },
        400
      );
    }

    const tokenHash = hashQrToken(rawToken);
    const [record] = await db
      .select({
        id: qrAttendanceTokens.id,
        actionType: qrAttendanceTokens.actionType,
        expiresAt: qrAttendanceTokens.expiresAt,
        usedAt: qrAttendanceTokens.usedAt,
        revokedAt: qrAttendanceTokens.revokedAt,
        isActive: users.isActive,
      })
      .from(qrAttendanceTokens)
      .innerJoin(users, eq(qrAttendanceTokens.employeeId, users.id))
      .where(eq(qrAttendanceTokens.tokenHash, tokenHash))
      .limit(1);

    if (!record || !record.isActive) {
      return jsonNoStore(
        {
          valid: false,
          code: 'INVALID_TOKEN',
          message: 'This QR code is invalid or no longer recognized.',
        },
        404
      );
    }

    if (record.revokedAt) {
      return jsonNoStore(
        {
          valid: false,
          code: 'TOKEN_REVOKED',
          actionType: record.actionType,
          expiresAt: record.expiresAt.toISOString(),
          message:
            'This QR code was replaced by a newer code. Please scan the latest QR on your PC.',
        },
        410
      );
    }

    if (record.usedAt) {
      return jsonNoStore(
        {
          valid: false,
          code: 'TOKEN_ALREADY_USED',
          actionType: record.actionType,
          expiresAt: record.expiresAt.toISOString(),
          message: 'This QR code has already been used.',
        },
        409
      );
    }

    if (record.expiresAt <= new Date()) {
      return jsonNoStore(
        {
          valid: false,
          code: 'TOKEN_EXPIRED',
          actionType: record.actionType,
          expiresAt: record.expiresAt.toISOString(),
          message:
            'This QR code expired after 5 minutes. Please scan the new QR on your PC.',
        },
        410
      );
    }

    return jsonNoStore(
      {
        valid: true,
        code: 'READY',
        actionType: record.actionType,
        expiresAt: record.expiresAt.toISOString(),
        message:
          record.actionType === 'check_in'
            ? 'Ready to verify office location for Check-In.'
            : 'Ready to verify office location for Check-Out.',
      },
      200
    );
  } catch (err) {
    console.error('[GET /api/attendance/qr/verify] Error:', err);
    return jsonNoStore(
      {
        valid: false,
        code: 'SERVER_ERROR',
        message: 'Unable to validate QR token right now.',
      },
      500
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      token?: unknown;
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

    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    if (!rawToken) {
      return jsonNoStore(
        {
          marked: false,
          code: 'INVALID_TOKEN',
          message: 'A valid QR token is required.',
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

    const accuracyMeters =
      typeof body.accuracyMeters === 'number' &&
      Number.isFinite(body.accuracyMeters) &&
      body.accuracyMeters >= 0
        ? Math.round((body.accuracyMeters + Number.EPSILON) * 100) / 100
        : null;

    const tokenHash = hashQrToken(rawToken);
    const [tokenRow] = await db
      .select({
        id: qrAttendanceTokens.id,
        employeeId: qrAttendanceTokens.employeeId,
        actionType: qrAttendanceTokens.actionType,
        expiresAt: qrAttendanceTokens.expiresAt,
        usedAt: qrAttendanceTokens.usedAt,
        revokedAt: qrAttendanceTokens.revokedAt,
        verificationResult: qrAttendanceTokens.verificationResult,
        userIsActive: users.isActive,
        userRole: users.role,
      })
      .from(qrAttendanceTokens)
      .innerJoin(users, eq(qrAttendanceTokens.employeeId, users.id))
      .where(eq(qrAttendanceTokens.tokenHash, tokenHash))
      .limit(1);

    if (!tokenRow) {
      return jsonNoStore(
        {
          marked: false,
          code: 'INVALID_TOKEN',
          message: 'This QR code is invalid or does not exist.',
        },
        404
      );
    }

    if (!tokenRow.userIsActive || tokenRow.userRole !== 'employee') {
      return jsonNoStore(
        {
          marked: false,
          code: 'ACCOUNT_INACTIVE',
          message: 'This employee account is inactive.',
        },
        403
      );
    }

    if (tokenRow.revokedAt) {
      return jsonNoStore(
        {
          marked: false,
          code: 'TOKEN_REVOKED',
          actionType: tokenRow.actionType,
          message:
            'This QR code was replaced by a newer code. Please scan the latest QR on your PC.',
        },
        410
      );
    }

    if (tokenRow.usedAt) {
      return jsonNoStore(
        {
          marked: false,
          code: 'TOKEN_ALREADY_USED',
          actionType: tokenRow.actionType,
          message: 'This QR code has already been used.',
        },
        409
      );
    }

    const now = new Date();
    if (tokenRow.expiresAt <= now) {
      if (tokenRow.verificationResult === null) {
        await db
          .update(qrAttendanceTokens)
          .set({ verificationResult: 'expired' })
          .where(
            and(
              eq(qrAttendanceTokens.id, tokenRow.id),
              isNull(qrAttendanceTokens.verificationResult)
            )
          );
      }

      return jsonNoStore(
        {
          marked: false,
          code: 'TOKEN_EXPIRED',
          actionType: tokenRow.actionType,
          message:
            'This QR code expired after 5 minutes. Please scan the new QR on your PC.',
        },
        410
      );
    }

    const geofence = evaluateOfficeGeofence(
      coordCheck.latitude,
      coordCheck.longitude
    );

    if (!geofence.allowed) {
      // Log rejected out-of-range attempt for audit without consuming usedAt
      await db
        .update(qrAttendanceTokens)
        .set({
          verifiedLat: coordCheck.latitude,
          verifiedLng: coordCheck.longitude,
          accuracyMeters,
          distanceMeters: geofence.distanceMeters,
          verificationResult: 'out_of_range',
        })
        .where(
          and(
            eq(qrAttendanceTokens.id, tokenRow.id),
            isNull(qrAttendanceTokens.usedAt),
            isNull(qrAttendanceTokens.revokedAt)
          )
        );

      return jsonNoStore(
        {
          marked: false,
          code: 'OUT_OF_RANGE',
          actionType: tokenRow.actionType,
          distanceMeters: geofence.distanceMeters,
          maxRadiusMeters: geofence.maxRadiusMeters,
          message: `Attendance rejected. You must be within ${geofence.maxRadiusMeters} meters of the office.`,
        },
        403
      );
    }

    // Confirm the employee is still eligible for this action today before claiming token
    const eligibleAction = await getEmployeeTodayAttendanceAction(
      tokenRow.employeeId
    );
    if (eligibleAction !== tokenRow.actionType) {
      const isHalfDay = eligibleAction === 'on_half_day';
      const eligibilityMessage = isHalfDay
        ? "You're on Half Day today."
        : eligibleAction === 'on_leave'
          ? 'Cannot mark attendance on an approved leave day.'
          : eligibleAction === 'already_completed'
            ? 'You have already completed check-in and check-out for today.'
            : tokenRow.actionType === 'check_in'
              ? 'You have already checked in today. Please generate a check-out QR code on your PC.'
              : 'Cannot check out before checking in for today.';

      return jsonNoStore(
        {
          marked: false,
          code: isHalfDay ? 'ON_HALF_DAY' : 'ACTION_NOT_ELIGIBLE',
          actionType: tokenRow.actionType,
          message: eligibilityMessage,
        },
        409
      );
    }

    // Atomic single-use claim preventing concurrent replay races
    const [claimed] = await db
      .update(qrAttendanceTokens)
      .set({
        usedAt: now,
        verifiedLat: coordCheck.latitude,
        verifiedLng: coordCheck.longitude,
        accuracyMeters,
        distanceMeters: geofence.distanceMeters,
        verificationResult: 'verified',
      })
      .where(
        and(
          eq(qrAttendanceTokens.id, tokenRow.id),
          isNull(qrAttendanceTokens.usedAt),
          isNull(qrAttendanceTokens.revokedAt),
          gt(qrAttendanceTokens.expiresAt, now)
        )
      )
      .returning({ id: qrAttendanceTokens.id });

    if (!claimed) {
      return jsonNoStore(
        {
          marked: false,
          code: 'TOKEN_ALREADY_USED',
          actionType: tokenRow.actionType,
          message: 'This QR code has already been used.',
        },
        409
      );
    }

    const qrNote = `Verified via QR + Geofence (${geofence.distanceMeters}m from office)`;
    const markResult =
      tokenRow.actionType === 'check_in'
        ? await performCheckIn({
            employeeId: tokenRow.employeeId,
            actorId: tokenRow.employeeId,
            actorRole: 'employee',
            notes: qrNote,
          })
        : await performCheckOut({
            employeeId: tokenRow.employeeId,
            actorRole: 'employee',
            notes: qrNote,
          });

    if (!markResult.ok) {
      return jsonNoStore(
        {
          marked: false,
          code: markResult.code,
          actionType: tokenRow.actionType,
          message: markResult.error,
        },
        markResult.status
      );
    }

    const markedAt =
      tokenRow.actionType === 'check_in'
        ? markResult.record.checkInTime
        : markResult.record.checkOutTime;

    return jsonNoStore(
      {
        marked: true,
        code: 'ATTENDANCE_MARKED',
        actionType: tokenRow.actionType,
        attendanceStatus: markResult.record.status,
        attendanceDate: markResult.record.date,
        markedAt,
        distanceMeters: geofence.distanceMeters,
        maxRadiusMeters: geofence.maxRadiusMeters,
        message:
          tokenRow.actionType === 'check_in'
            ? `Check-in verified and recorded (${markResult.record.status}).`
            : 'Check-out verified and recorded.',
      },
      200
    );
  } catch (err) {
    console.error('[POST /api/attendance/qr/verify] Error:', err);
    return jsonNoStore(
      {
        marked: false,
        code: 'SERVER_ERROR',
        message:
          err instanceof Error
            ? `Failed to verify QR attendance: ${err.message}`
            : 'Failed to verify QR attendance.',
      },
      500
    );
  }
}
