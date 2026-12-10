import bcrypt from 'bcryptjs';
import { and, eq, ne } from 'drizzle-orm';
import { db, users } from '@/db';
import { deleteCloudinaryAsset } from '@/lib/cloudinary';
import {
  isValidCloudinaryUrl,
  isValidHHMM,
  isValidIsoDate,
  isValidUuid,
  mapDbUserToEmployee,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin, requireSession } from '@/lib/serverSession';
import { timeToMinutes } from '@/lib/timeUtils';

export const dynamic = 'force-dynamic';

const BCRYPT_ROUNDS = 12;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSession(request);
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid employee identifier.' }, 400);
    }

    if (sessionUser.role === 'employee' && sessionUser.id !== id) {
      return jsonNoStore(
        { error: 'Forbidden: you can only access your own employee profile.' },
        403
      );
    }

    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'employee')))
      .limit(1);

    if (!row) {
      return jsonNoStore({ error: 'Employee not found.' }, 404);
    }

    return jsonNoStore({
      employee: mapDbUserToEmployee(row, sessionUser.role === 'admin'),
    });
  } catch (err) {
    console.error('[GET /api/employees/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to fetch employee: ${err.message}`
            : 'Failed to fetch employee.',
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

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return jsonNoStore({ error: 'Invalid employee identifier.' }, 400);
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'employee')))
      .limit(1);

    if (!existing) {
      return jsonNoStore({ error: 'Employee not found.' }, 404);
    }

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      department?: unknown;
      designation?: unknown;
      monthlyBaseSalary?: unknown;
      schedule?: { startTime?: unknown; endTime?: unknown };
      graceMinutes?: unknown;
      status?: unknown;
      joinDate?: unknown;
      avatarUrl?: unknown;
      avatarPublicId?: unknown;
    } | null;

    if (!body || typeof body !== 'object') {
      return jsonNoStore({ error: 'Invalid request payload.' }, 400);
    }

    const nextValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        return jsonNoStore({ error: 'Employee name cannot be empty.' }, 400);
      }
      nextValues.name = name;
    }

    if (body.email !== undefined) {
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@') || email.length > 255) {
        return jsonNoStore({ error: 'Please provide a valid work email.' }, 400);
      }

      const [conflict] = await db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(and(eq(users.email, email), ne(users.id, id)))
        .limit(1);

      if (conflict) {
        return jsonNoStore(
          {
            error:
              conflict.role === 'admin'
                ? 'Employee email cannot match the Administrator email address.'
                : 'Another employee already uses this email address.',
          },
          409
        );
      }
      nextValues.email = email;
    }

    if (body.password !== undefined && body.password !== '') {
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 6) {
        return jsonNoStore(
          { error: 'New employee password must be at least 6 characters.' },
          400
        );
      }
      nextValues.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    }

    if (body.department !== undefined) {
      const department =
        typeof body.department === 'string'
          ? body.department.trim().slice(0, 100)
          : '';
      nextValues.department = department;
    }

    if (body.designation !== undefined) {
      const designation =
        typeof body.designation === 'string' ? body.designation.trim() : '';
      if (!designation) {
        return jsonNoStore({ error: 'Designation cannot be empty.' }, 400);
      }
      nextValues.designation = designation;
    }

    if (body.monthlyBaseSalary !== undefined) {
      const salary = Number(body.monthlyBaseSalary);
      if (!Number.isFinite(salary) || salary < 0) {
        return jsonNoStore(
          { error: 'Monthly base salary must be a valid non-negative number.' },
          400
        );
      }
      nextValues.monthlyBaseSalary = (
        Math.round((salary + Number.EPSILON) * 100) / 100
      ).toFixed(2);
    }

    if (body.schedule !== undefined) {
      const startTime =
        typeof body.schedule?.startTime === 'string'
          ? body.schedule.startTime.trim()
          : existing.shiftStart;
      const endTime =
        typeof body.schedule?.endTime === 'string'
          ? body.schedule.endTime.trim()
          : existing.shiftEnd;

      if (!isValidHHMM(startTime) || !isValidHHMM(endTime)) {
        return jsonNoStore(
          { error: 'Shift start and end times must use 24-hour HH:mm format.' },
          400
        );
      }
      if (timeToMinutes(endTime) === timeToMinutes(startTime)) {
        return jsonNoStore(
          { error: 'Shift end time must differ from start time.' },
          400
        );
      }
      nextValues.shiftStart = startTime;
      nextValues.shiftEnd = endTime;
    }

    if (body.graceMinutes !== undefined) {
      if (
        typeof body.graceMinutes !== 'number' ||
        !Number.isInteger(body.graceMinutes) ||
        body.graceMinutes < 0 ||
        body.graceMinutes > 180
      ) {
        return jsonNoStore(
          {
            error:
              'Check-in grace time must be a whole number between 0 and 180 minutes.',
          },
          400
        );
      }
      nextValues.graceMinutes = body.graceMinutes;
    }

    if (body.status !== undefined) {
      if (body.status !== 'Active' && body.status !== 'Inactive') {
        return jsonNoStore(
          { error: 'Status must be "Active" or "Inactive".' },
          400
        );
      }
      nextValues.isActive = body.status === 'Active';
    }

    if (body.joinDate !== undefined) {
      const joinDate =
        typeof body.joinDate === 'string' ? body.joinDate.trim() : '';
      if (!isValidIsoDate(joinDate)) {
        return jsonNoStore(
          { error: 'Join date must use YYYY-MM-DD format.' },
          400
        );
      }
      nextValues.joinDate = joinDate;
    }

    let oldPublicIdToDelete: string | null = null;
    if (body.avatarUrl !== undefined) {
      if (body.avatarUrl === null || body.avatarUrl === '') {
        nextValues.avatarUrl = null;
        nextValues.avatarPublicId = null;
        if (existing.avatarPublicId) {
          oldPublicIdToDelete = existing.avatarPublicId;
        }
      } else if (
        typeof body.avatarUrl === 'string' &&
        isValidCloudinaryUrl(body.avatarUrl.trim())
      ) {
        const nextPublicId =
          typeof body.avatarPublicId === 'string' && body.avatarPublicId.trim()
            ? body.avatarPublicId.trim().slice(0, 255)
            : null;
        nextValues.avatarUrl = body.avatarUrl.trim();
        nextValues.avatarPublicId = nextPublicId;
        if (
          existing.avatarPublicId &&
          existing.avatarPublicId !== nextPublicId
        ) {
          oldPublicIdToDelete = existing.avatarPublicId;
        }
      } else {
        return jsonNoStore(
          { error: 'Profile photo URL must be a valid HTTPS Cloudinary URL.' },
          400
        );
      }
    }

    const [updated] = await db
      .update(users)
      .set(nextValues)
      .where(and(eq(users.id, id), eq(users.role, 'employee')))
      .returning();

    if (oldPublicIdToDelete) {
      void deleteCloudinaryAsset(oldPublicIdToDelete);
    }

    return jsonNoStore({
      employee: mapDbUserToEmployee(updated, true),
    });
  } catch (err) {
    console.error('[PATCH /api/employees/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to update employee: ${err.message}`
            : 'Failed to update employee.',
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
      return jsonNoStore({ error: 'Invalid employee identifier.' }, 400);
    }

    const [deleted] = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.role, 'employee')))
      .returning({
        id: users.id,
        avatarPublicId: users.avatarPublicId,
      });

    if (!deleted) {
      return jsonNoStore({ error: 'Employee not found.' }, 404);
    }

    if (deleted.avatarPublicId) {
      void deleteCloudinaryAsset(deleted.avatarPublicId);
    }

    return jsonNoStore({ ok: true, deletedId: deleted.id });
  } catch (err) {
    console.error('[DELETE /api/employees/[id]] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to delete employee: ${err.message}`
            : 'Failed to delete employee.',
      },
      500
    );
  }
}
