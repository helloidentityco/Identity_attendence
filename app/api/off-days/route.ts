import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { companyOffDays, db } from '@/db';
import {
  isValidIsoDate,
  isValidYearMonth,
  mapDbOffDayToUi,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin, requireHrAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireHrAccess(request);
    if (auth.response) return auth.response;

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month')?.trim();

    if (monthParam && !isValidYearMonth(monthParam)) {
      return jsonNoStore(
        { error: 'month query parameter must use YYYY-MM format.' },
        400
      );
    }

    const rows = monthParam
      ? await (() => {
          const [y, m] = monthParam.split('-').map(Number);
          const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const startIso = `${monthParam}-01`;
          const endIso = `${monthParam}-${String(lastDay).padStart(2, '0')}`;
          return db
            .select()
            .from(companyOffDays)
            .where(
              and(
                gte(companyOffDays.offDate, startIso),
                lte(companyOffDays.offDate, endIso)
              )
            )
            .orderBy(asc(companyOffDays.offDate));
        })()
      : await db
          .select()
          .from(companyOffDays)
          .orderBy(asc(companyOffDays.offDate));

    return jsonNoStore({
      offDays: rows.map(mapDbOffDayToUi),
    });
  } catch (err) {
    console.error('[GET /api/off-days] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load company off-days: ${err.message}`
            : 'Failed to load company off-days.',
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
      offDate?: unknown;
      type?: unknown;
      title?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const offDate =
      typeof body.offDate === 'string' ? body.offDate.trim() : '';
    const type = body.type;
    const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';

    if (!isValidIsoDate(offDate)) {
      return jsonNoStore(
        { error: 'offDate must use YYYY-MM-DD format.' },
        400
      );
    }

    if (type !== 'public_holiday' && type !== 'saturday_off') {
      return jsonNoStore(
        { error: 'type must be "public_holiday" or "saturday_off".' },
        400
      );
    }

    if (type === 'saturday_off') {
      const [y, m, d] = offDate.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dow !== 6) {
        return jsonNoStore(
          { error: 'Selected date for a Saturday Off-Day must be a Saturday.' },
          400
        );
      }
    }

    if (type === 'public_holiday' && !rawTitle) {
      return jsonNoStore(
        { error: 'Please provide a title for the public holiday.' },
        400
      );
    }

    const title = rawTitle || 'Saturday Off';

    const [existing] = await db
      .select({ id: companyOffDays.id })
      .from(companyOffDays)
      .where(eq(companyOffDays.offDate, offDate))
      .limit(1);

    if (existing) {
      return jsonNoStore(
        { error: 'An off-day or holiday is already scheduled on this date.' },
        409
      );
    }

    const [inserted] = await db
      .insert(companyOffDays)
      .values({
        offDate,
        type,
        title,
        createdBy: adminUser.id,
      })
      .returning();

    return jsonNoStore({ offDay: mapDbOffDayToUi(inserted) }, 201);
  } catch (err) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      return jsonNoStore(
        { error: 'An off-day or holiday is already scheduled on this date.' },
        409
      );
    }
    console.error('[POST /api/off-days] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to add company off-day: ${err.message}`
            : 'Failed to add company off-day.',
      },
      500
    );
  }
}
