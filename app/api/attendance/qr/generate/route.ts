import { NextRequest } from 'next/server';
import { and, eq, isNull } from 'drizzle-orm';
import { db, qrAttendanceTokens } from '@/db';
import { getEmployeeTodayAttendanceAction } from '@/lib/attendanceService';
import { QR_TOKEN_TTL_SECONDS } from '@/lib/geofence';
import {
  buildQrVerificationUrl,
  generateRawQrToken,
  getQrTokenExpiry,
  hashQrToken,
} from '@/lib/qrToken';
import { jsonNoStore, requireSession } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

function resolveVerificationOrigin(request: NextRequest): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/$/, '');
  }

  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim();
  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();

  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  return request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireSession(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    if (actor.role !== 'employee') {
      return jsonNoStore(
        {
          error: 'Only employee accounts can generate QR attendance codes.',
          code: 'EMPLOYEE_ONLY',
        },
        403
      );
    }

    const actionState = await getEmployeeTodayAttendanceAction(actor.id);
    if (actionState === 'already_completed') {
      return jsonNoStore(
        {
          error:
            'You have already checked in and checked out for today. No further QR attendance code is needed.',
          code: 'ALREADY_COMPLETED',
        },
        409
      );
    }

    if (actionState === 'on_half_day') {
      return jsonNoStore(
        {
          error: "You're on Half Day today.",
          code: 'ON_HALF_DAY',
        },
        409
      );
    }

    if (actionState === 'on_leave') {
      return jsonNoStore(
        {
          error:
            'You are on approved leave today. Attendance QR codes are disabled on leave days.',
          code: 'ON_APPROVED_LEAVE',
        },
        409
      );
    }

    const now = new Date();

    // Revoke any previous unused, unrevoked tokens for this employee before issuing a fresh one
    await db
      .update(qrAttendanceTokens)
      .set({ revokedAt: now })
      .where(
        and(
          eq(qrAttendanceTokens.employeeId, actor.id),
          isNull(qrAttendanceTokens.usedAt),
          isNull(qrAttendanceTokens.revokedAt)
        )
      );

    const rawToken = generateRawQrToken();
    const tokenHash = hashQrToken(rawToken);
    const expiresAt = getQrTokenExpiry(now);

    const [inserted] = await db
      .insert(qrAttendanceTokens)
      .values({
        tokenHash,
        employeeId: actor.id,
        actionType: actionState,
        expiresAt,
      })
      .returning({
        id: qrAttendanceTokens.id,
        actionType: qrAttendanceTokens.actionType,
        expiresAt: qrAttendanceTokens.expiresAt,
      });

    const origin = resolveVerificationOrigin(request);
    const verificationUrl = buildQrVerificationUrl(origin, rawToken);

    return jsonNoStore(
      {
        tokenId: inserted.id,
        verificationUrl,
        actionType: inserted.actionType,
        expiresAt: inserted.expiresAt.toISOString(),
        ttlSeconds: QR_TOKEN_TTL_SECONDS,
      },
      200
    );
  } catch (err) {
    console.error('[POST /api/attendance/qr/generate] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to generate QR attendance code: ${err.message}`
            : 'Failed to generate QR attendance code.',
      },
      500
    );
  }
}
