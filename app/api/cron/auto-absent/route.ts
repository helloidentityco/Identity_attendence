import {
  resolveDefaultCronTargetDate,
  runAutoAbsentForDate,
} from '@/lib/autoAbsentService';
import { isValidIsoDate } from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      const authHeader = request.headers.get('authorization');
      if (authHeader !== `Bearer ${cronSecret}`) {
        return jsonNoStore({ error: 'Unauthorized cron invocation.' }, 401);
      }
    } else {
      const auth = await requireAdmin(request);
      if (auth.response) return auth.response;
    }

    const url = new URL(request.url);
    const dateParam = url.searchParams.get('date')?.trim();
    if (dateParam && !isValidIsoDate(dateParam)) {
      return jsonNoStore(
        { error: 'date query parameter must use YYYY-MM-DD format.' },
        400
      );
    }

    const targetDate = dateParam || resolveDefaultCronTargetDate();
    const result = await runAutoAbsentForDate(targetDate, {
      triggerSource: 'cron',
    });

    return jsonNoStore({ ok: true, ...result });
  } catch (err) {
    console.error('[GET /api/cron/auto-absent] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to run auto-absent job: ${err.message}`
            : 'Failed to run auto-absent job.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin(request, { checkCsrf: true });
    if (auth.response) return auth.response;

    const body = (await request.json().catch(() => null)) as {
      date?: unknown;
      force?: unknown;
    } | null;

    const rawDate =
      body && typeof body.date === 'string' ? body.date.trim() : '';
    if (rawDate && !isValidIsoDate(rawDate)) {
      return jsonNoStore(
        { error: 'date must use YYYY-MM-DD format.' },
        400
      );
    }

    const targetDate = rawDate || resolveDefaultCronTargetDate();
    const force = Boolean(body?.force === true);

    const result = await runAutoAbsentForDate(targetDate, {
      triggerSource: 'manual_admin',
      force,
    });

    return jsonNoStore({ ok: true, ...result });
  } catch (err) {
    console.error('[POST /api/cron/auto-absent] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to execute manual auto-absent run: ${err.message}`
            : 'Failed to execute manual auto-absent run.',
      },
      500
    );
  }
}
