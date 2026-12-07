import { NextRequest } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, qrAttendanceTokens } from '@/db';
import { isValidUuid } from '@/lib/dbMappers';
import { jsonNoStore, requireSession } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

type QrPollStatus = 'pending' | 'verified' | 'expired' | 'revoked';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSession(request);
    if (auth.response) return auth.response;
    const actor = auth.user;

    if (actor.role !== 'employee') {
      return jsonNoStore(
        {
          error: 'Only employee accounts can poll QR attendance status.',
          code: 'EMPLOYEE_ONLY',
        },
        403
      );
    }

    const tokenId = request.nextUrl.searchParams.get('tokenId')?.trim() ?? '';
    if (!isValidUuid(tokenId)) {
      return jsonNoStore(
        { error: 'Valid tokenId query parameter is required.' },
        400
      );
    }

    const [row] = await db
      .select({
        id: qrAttendanceTokens.id,
        actionType: qrAttendanceTokens.actionType,
        expiresAt: qrAttendanceTokens.expiresAt,
        usedAt: qrAttendanceTokens.usedAt,
        revokedAt: qrAttendanceTokens.revokedAt,
        verificationResult: qrAttendanceTokens.verificationResult,
        distanceMeters: qrAttendanceTokens.distanceMeters,
      })
      .from(qrAttendanceTokens)
      .where(
        and(
          eq(qrAttendanceTokens.id, tokenId),
          eq(qrAttendanceTokens.employeeId, actor.id)
        )
      )
      .limit(1);

    if (!row) {
      return jsonNoStore({ error: 'QR attendance token not found.' }, 404);
    }

    const now = new Date();
    let status: QrPollStatus = 'pending';
    if (row.usedAt) {
      status = 'verified';
    } else if (row.revokedAt) {
      status = 'revoked';
    } else if (row.expiresAt <= now) {
      status = 'expired';
    }

    return jsonNoStore(
      {
        tokenId: row.id,
        actionType: row.actionType,
        status,
        expiresAt: row.expiresAt.toISOString(),
        usedAt: row.usedAt ? row.usedAt.toISOString() : null,
        verificationResult: row.verificationResult ?? null,
        distanceMeters: row.distanceMeters ?? null,
      },
      200
    );
  } catch (err) {
    console.error('[GET /api/attendance/qr/status] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to fetch QR attendance status: ${err.message}`
            : 'Failed to fetch QR attendance status.',
      },
      500
    );
  }
}
