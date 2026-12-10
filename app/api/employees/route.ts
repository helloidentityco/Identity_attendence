import bcrypt from 'bcryptjs';
import { asc, eq } from 'drizzle-orm';
import { db, users } from '@/db';
import {
  getKarachiTodayIso,
  isValidCloudinaryUrl,
  isValidHHMM,
  isValidIsoDate,
  mapDbUserToEmployee,
} from '@/lib/dbMappers';
import { jsonNoStore, requireAdmin, requireHrAccess } from '@/lib/serverSession';
import { timeToMinutes } from '@/lib/timeUtils';

export const dynamic = 'force-dynamic';

const BCRYPT_ROUNDS = 12;
const AVATAR_TONES = [
  'bg-[#0023BC] text-white',
  'bg-[#000000] text-white dark:bg-white dark:text-black',
  'bg-[#B8F00F] text-[#000000]',
];

export async function GET(request: Request) {
  try {
    const auth = await requireHrAccess(request);
    if (auth.response) return auth.response;
    const sessionUser = auth.user;

    if (sessionUser.role === 'admin') {
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.role, 'employee'))
        .orderBy(asc(users.employeeCode), asc(users.createdAt));

      return jsonNoStore({
        employees: rows.map((row) => mapDbUserToEmployee(row, true)),
      });
    }

    // Strict RBAC: employees only receive their own profile with salary stripped
    return jsonNoStore({
      employees: [mapDbUserToEmployee(sessionUser, false)],
    });
  } catch (err) {
    console.error('[GET /api/employees] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to load employees: ${err.message}`
            : 'Failed to load employees.',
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

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim().slice(0, 100)
        : '';
    const designation =
      typeof body.designation === 'string' ? body.designation.trim() : '';
    const monthlyBaseSalary = Number(body.monthlyBaseSalary);
    const startTime =
      typeof body.schedule?.startTime === 'string'
        ? body.schedule.startTime.trim()
        : '09:00';
    const endTime =
      typeof body.schedule?.endTime === 'string'
        ? body.schedule.endTime.trim()
        : '17:00';
    let graceMinutes = 0;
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
      graceMinutes = body.graceMinutes;
    }
    const isActive = body.status !== 'Inactive';
    const joinDate =
      typeof body.joinDate === 'string' && isValidIsoDate(body.joinDate.trim())
        ? body.joinDate.trim()
        : getKarachiTodayIso();

    let avatarUrl: string | null = null;
    let avatarPublicId: string | null = null;
    if (body.avatarUrl !== undefined && body.avatarUrl !== null && body.avatarUrl !== '') {
      if (typeof body.avatarUrl !== 'string' || !isValidCloudinaryUrl(body.avatarUrl.trim())) {
        return jsonNoStore(
          { error: 'Profile photo URL must be a valid HTTPS Cloudinary URL.' },
          400
        );
      }
      avatarUrl = body.avatarUrl.trim();
      avatarPublicId =
        typeof body.avatarPublicId === 'string' && body.avatarPublicId.trim()
          ? body.avatarPublicId.trim().slice(0, 255)
          : null;
    }

    if (!name || !email || !designation) {
      return jsonNoStore(
        { error: 'Please complete name, email, and designation.' },
        400
      );
    }
    if (!email.includes('@') || email.length > 255) {
      return jsonNoStore({ error: 'Please provide a valid work email.' }, 400);
    }
    if (password.length < 6) {
      return jsonNoStore(
        { error: 'Employee login password must be at least 6 characters.' },
        400
      );
    }
    if (!Number.isFinite(monthlyBaseSalary) || monthlyBaseSalary < 0) {
      return jsonNoStore(
        { error: 'Monthly base salary must be a valid non-negative number.' },
        400
      );
    }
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

    // Check duplicate email against all users (admin + employees)
    const [existingEmail] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingEmail) {
      return jsonNoStore(
        {
          error:
            existingEmail.role === 'admin'
              ? 'Employee email cannot match the Administrator email address.'
              : 'Another employee already uses this email address.',
        },
        409
      );
    }

    // Derive next sequential EMP-XXX employeeCode
    const existingEmployees = await db
      .select({ employeeCode: users.employeeCode })
      .from(users)
      .where(eq(users.role, 'employee'));

    let maxCodeNum = 100;
    for (const row of existingEmployees) {
      const m = /^EMP-(\d+)$/i.exec(row.employeeCode ?? '');
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxCodeNum) maxCodeNum = n;
      }
    }
    const employeeCode = `EMP-${maxCodeNum + 1}`;
    const avatarColor =
      AVATAR_TONES[existingEmployees.length % AVATAR_TONES.length];

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const salaryFormatted = (
      Math.round((monthlyBaseSalary + Number.EPSILON) * 100) / 100
    ).toFixed(2);

    const [inserted] = await db
      .insert(users)
      .values({
        employeeCode,
        name,
        email,
        passwordHash,
        role: 'employee',
        department,
        designation,
        monthlyBaseSalary: salaryFormatted,
        shiftStart: startTime,
        shiftEnd: endTime,
        graceMinutes,
        joinDate,
        avatarColor,
        avatarUrl,
        avatarPublicId,
        isActive,
      })
      .returning();

    return jsonNoStore(
      { employee: mapDbUserToEmployee(inserted, true) },
      201
    );
  } catch (err) {
    console.error('[POST /api/employees] Error:', err);
    return jsonNoStore(
      {
        error:
          err instanceof Error
            ? `Failed to create employee: ${err.message}`
            : 'Failed to create employee.',
      },
      500
    );
  }
}
