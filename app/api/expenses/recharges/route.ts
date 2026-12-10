import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { budgetRecharges, db, users } from '@/db';
import { isValidIsoDate, isValidYearMonth } from '@/lib/dbMappers';
import { jsonNoStore, requireExpenseAccess } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireExpenseAccess(request);
    if (auth.response) return auth.response;

    const url = new URL(request.url);
    const monthParam = url.searchParams.get('month')?.trim();

    if (monthParam && !isValidYearMonth(monthParam)) {
      return jsonNoStore(
        { error: 'month query parameter must use YYYY-MM format.' },
        400
      );
    }

    const baseQuery = db
      .select({
        id: budgetRecharges.id,
        rechargeDate: budgetRecharges.rechargeDate,
        amount: budgetRecharges.amount,
        note: budgetRecharges.note,
        createdBy: budgetRecharges.createdBy,
        createdByName: users.name,
        createdAt: budgetRecharges.createdAt,
      })
      .from(budgetRecharges)
      .leftJoin(users, eq(budgetRecharges.createdBy, users.id));

    const rows = monthParam
      ? await (() => {
          const [y, m] = monthParam.split('-').map(Number);
          const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const startIso = `${monthParam}-01`;
          const endIso = `${monthParam}-${String(lastDay).padStart(2, '0')}`;
          return baseQuery
            .where(
              and(
                gte(budgetRecharges.rechargeDate, startIso),
                lte(budgetRecharges.rechargeDate, endIso)
              )
            )
            .orderBy(
              desc(budgetRecharges.rechargeDate),
              desc(budgetRecharges.createdAt)
            );
        })()
      : await baseQuery.orderBy(
          desc(budgetRecharges.rechargeDate),
          desc(budgetRecharges.createdAt)
        );

    return jsonNoStore({
      recharges: rows.map((r) => ({
        id: r.id,
        rechargeDate: r.rechargeDate,
        amount: Number(r.amount) || 0,
        note: r.note ?? undefined,
        createdBy: r.createdBy ?? null,
        createdByName: r.createdByName ?? 'System',
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[GET /api/expenses/recharges] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load budget recharges: ${err.message}`
            : 'Failed to load budget recharges.',
      },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireExpenseAccess(request, { checkCsrf: true });
    if (auth.response) return auth.response;
    const actor = auth.user;

    const body = (await request.json().catch(() => null)) as {
      rechargeDate?: unknown;
      amount?: unknown;
      note?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const rechargeDate =
      typeof body.rechargeDate === 'string' ? body.rechargeDate.trim() : '';
    const rawAmount = Number(body.amount);
    const note =
      typeof body.note === 'string' && body.note.trim()
        ? body.note.trim()
        : null;

    if (!isValidIsoDate(rechargeDate)) {
      return jsonNoStore(
        { error: 'rechargeDate must use YYYY-MM-DD format.' },
        400
      );
    }

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      return jsonNoStore(
        { error: 'amount must be a positive number greater than 0.' },
        400
      );
    }

    const [created] = await db
      .insert(budgetRecharges)
      .values({
        rechargeDate,
        amount: rawAmount.toFixed(2),
        note,
        createdBy: actor.id,
      })
      .returning();

    return jsonNoStore(
      {
        recharge: {
          id: created.id,
          rechargeDate: created.rechargeDate,
          amount: Number(created.amount) || 0,
          note: created.note ?? undefined,
          createdBy: created.createdBy ?? null,
          createdByName: actor.name,
          createdAt: created.createdAt.toISOString(),
        },
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/expenses/recharges] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to add budget recharge: ${err.message}`
            : 'Failed to add budget recharge.',
      },
      500
    );
  }
}
