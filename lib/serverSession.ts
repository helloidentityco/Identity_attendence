import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, users, type UserRecord } from '@/db';

export const SESSION_COOKIE_NAME = 'identity_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  sub: string;
  role: 'admin' | 'employee' | 'manager';
  iat: number;
  exp: number;
}

const globalForSession = globalThis as unknown as {
  __identitySessionFallbackKey?: Buffer;
};

/**
 * Resolves the HS256 JWT signing key exclusively on the server:
 * 1. process.env.JWT_SECRET or process.env.AUTH_SECRET (preferred if configured)
 * 2. HMAC-SHA256 derived from process.env.DATABASE_URL (stable across restarts)
 * 3. In-memory crypto.randomBytes(32) fallback (never hardcoded)
 */
function getSigningKey(): Buffer {
  const configuredSecret =
    process.env.JWT_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (configuredSecret) {
    return crypto.createHash('sha256').update(configuredSecret).digest();
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return crypto
      .createHmac('sha256', 'identity-jwt-signing-key-v1')
      .update(dbUrl)
      .digest();
  }

  if (!globalForSession.__identitySessionFallbackKey) {
    globalForSession.__identitySessionFallbackKey = crypto.randomBytes(32);
  }
  return globalForSession.__identitySessionFallbackKey;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

const JWT_HEADER_B64 = base64UrlEncode(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' })
);

export function createSessionToken(params: {
  userId: string;
  role: 'admin' | 'employee' | 'manager';
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    sub: params.userId,
    role: params.role,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };

  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${JWT_HEADER_B64}.${payloadB64}`;
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(signingInput)
    .digest();
  const sigB64 = base64UrlEncode(sig);
  return `${signingInput}.${sigB64}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, providedSigB64] = parts;
  if (!headerB64 || !payloadB64 || !providedSigB64) return null;

  try {
    const header = JSON.parse(
      base64UrlDecode(headerB64).toString('utf8')
    ) as { alg?: unknown; typ?: unknown };

    // Explicitly pin HS256 to reject alg=none or algorithm confusion
    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      return null;
    }

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getSigningKey())
      .update(signingInput)
      .digest();
    const providedSig = base64UrlDecode(providedSigB64);

    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(
      base64UrlDecode(payloadB64).toString('utf8')
    ) as Partial<SessionTokenPayload>;

    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      (decoded.role !== 'admin' &&
        decoded.role !== 'employee' &&
        decoded.role !== 'manager') ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.iat !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp <= nowSec) return null;

    return decoded as SessionTokenPayload;
  } catch {
    return null;
  }
}

function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

/**
 * Emits HttpOnly; Secure; SameSite=None; Partitioned over HTTPS (required for embedded iframe previews),
 * and HttpOnly; SameSite=Lax over plain local HTTP (e.g. localhost smoke tests).
 */
export function buildSessionCookieHeader(
  request: Request,
  token: string
): string {
  const secure = isHttpsRequest(request);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const secure = isHttpsRequest(request);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function extractSessionTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(';');
  for (const raw of cookies) {
    const idx = raw.indexOf('=');
    if (idx === -1) continue;
    const name = raw.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = raw.slice(idx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

/**
 * Validates same-origin CSRF boundary for cookie-authenticated mutations.
 * Blocks cross-origin browser requests while permitting same-origin requests and custom X-Requested-With calls.
 */
export function verifyMutationOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    // Non-browser / curl / same-origin fetch without Origin header
    return true;
  }

  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  const hostHeader = request.headers.get('host')?.trim().toLowerCase();
  const expectedHost = forwardedHost || hostHeader;

  if (!expectedHost) return false;

  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host.toLowerCase() === expectedHost) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function jsonNoStore<T>(
  data: T,
  status: number = 200,
  extraHeaders?: Record<string, string>
): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...extraHeaders,
    },
  });
}

/**
 * Resolves the active authenticated UserRecord directly from Neon PostgreSQL.
 * Returns null if cookie is missing, invalid, expired, user not found, inactive, or role drifted.
 */
export async function getSessionUser(
  request: Request
): Promise<UserRecord | null> {
  const token = extractSessionTokenFromRequest(request);
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);

  if (!user || !user.isActive || user.role !== payload.role) {
    return null;
  }

  return user;
}

export async function requireSession(
  request: Request,
  options?: { checkCsrf?: boolean }
): Promise<{ user: UserRecord; response?: never } | { user?: never; response: NextResponse }> {
  if (options?.checkCsrf && !verifyMutationOrigin(request)) {
    return {
      response: jsonNoStore(
        { error: 'Forbidden: cross-origin state-changing request rejected.' },
        403
      ),
    };
  }

  const user = await getSessionUser(request);
  if (!user) {
    return {
      response: jsonNoStore(
        { error: 'Unauthorized: please sign in to continue.' },
        401
      ),
    };
  }

  return { user };
}

export async function requireRoles(
  request: Request,
  allowedRoles: readonly ('admin' | 'employee' | 'manager')[],
  options?: { checkCsrf?: boolean },
  forbiddenMessage: string = 'Forbidden: insufficient permissions.'
): Promise<{ user: UserRecord; response?: never } | { user?: never; response: NextResponse }> {
  const auth = await requireSession(request, options);
  if (auth.response) return auth;

  if (!allowedRoles.includes(auth.user.role)) {
    return {
      response: jsonNoStore({ error: forbiddenMessage }, 403),
    };
  }

  return { user: auth.user };
}

export async function requireAdmin(
  request: Request,
  options?: { checkCsrf?: boolean }
): Promise<{ user: UserRecord; response?: never } | { user?: never; response: NextResponse }> {
  return requireRoles(
    request,
    ['admin'],
    options,
    'Forbidden: administrator privileges required.'
  );
}

export async function requireExpenseAccess(
  request: Request,
  options?: { checkCsrf?: boolean }
): Promise<{ user: UserRecord; response?: never } | { user?: never; response: NextResponse }> {
  return requireRoles(
    request,
    ['admin', 'manager'],
    options,
    'Forbidden: administrator or manager access required for Daily Expenses.'
  );
}

export async function requireHrAccess(
  request: Request,
  options?: { checkCsrf?: boolean }
): Promise<{ user: UserRecord; response?: never } | { user?: never; response: NextResponse }> {
  return requireRoles(
    request,
    ['admin', 'employee'],
    options,
    'Forbidden: manager accounts only have access to Daily Expenses.'
  );
}
