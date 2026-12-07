import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';

export const dynamic = 'force-dynamic';

/**
 * Strips credentials / connection strings from error text so secrets are never leaked.
 */
function redactSecrets(input: string): string {
  return input
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]')
    .replace(/password=[^\s&'"]+/gi, 'password=[REDACTED]');
}

function parseSafeError(err: unknown): {
  message: string;
  code: string | null;
  cause: string | null;
} {
  if (!(err instanceof Error)) {
    return {
      message: redactSecrets(String(err)),
      code: null,
      cause: null,
    };
  }

  const errWithCode = err as Error & {
    code?: unknown;
    cause?: unknown;
  };

  let causeText: string | null = null;
  if (errWithCode.cause instanceof Error) {
    const nestedCode = (errWithCode.cause as Error & { code?: unknown }).code;
    causeText = redactSecrets(
      nestedCode
        ? `[${String(nestedCode)}] ${errWithCode.cause.message}`
        : errWithCode.cause.message
    );
  } else if (errWithCode.cause !== undefined && errWithCode.cause !== null) {
    causeText = redactSecrets(String(errWithCode.cause));
  }

  return {
    message: redactSecrets(err.message || 'Unknown database error'),
    code:
      typeof errWithCode.code === 'string' || typeof errWithCode.code === 'number'
        ? String(errWithCode.code)
        : null,
    cause: causeText,
  };
}

export async function GET() {
  const startedAt = performance.now();
  const rawUrl = process.env.DATABASE_URL?.trim();

  if (!rawUrl) {
    return NextResponse.json(
      {
        connected: false,
        latencyMs: Math.round(performance.now() - startedAt),
        error: {
          code: 'ENV_MISSING',
          message:
            'DATABASE_URL is not set. Add it to .env.local (local dev) or your hosting environment variables and restart the server.',
          cause: null,
        },
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Validate URL structure safely without ever exposing credentials
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== 'postgres:' && parsedUrl.protocol !== 'postgresql:') {
      throw new Error(`Unsupported protocol "${parsedUrl.protocol}"`);
    }
  } catch (err) {
    return NextResponse.json(
      {
        connected: false,
        latencyMs: Math.round(performance.now() - startedAt),
        error: {
          code: 'INVALID_DATABASE_URL',
          message:
            'DATABASE_URL is malformed. Expected a valid postgresql://... connection string.',
          cause: parseSafeError(err).message,
        },
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const endpointType = parsedUrl.hostname.includes('-pooler')
    ? 'Pooled (-pooler)'
    : 'Direct';
  const sslMode = parsedUrl.searchParams.get('sslmode') ?? 'not-specified';
  const channelBinding =
    parsedUrl.searchParams.get('channel_binding') ?? 'not-specified';

  try {
    const sql = neon(rawUrl);
    const rows = await sql`
      SELECT
        1 AS ok,
        version() AS server_version,
        current_database() AS database_name
    `;
    const tableRows = await sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
      ORDER BY table_name ASC
    `;
    const latencyMs = Math.round(performance.now() - startedAt);
    const row = rows[0] as
      | { ok: number; server_version: string; database_name: string }
      | undefined;
    const tables = (tableRows as { table_name: string }[]).map(
      (r) => r.table_name
    );

    return NextResponse.json(
      {
        connected: row?.ok === 1,
        database: row?.database_name ?? null,
        serverVersion: row?.server_version ?? null,
        endpointType,
        sslMode,
        channelBinding,
        tables,
        tableCount: tables.length,
        latencyMs,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const safeError = parseSafeError(err);

    return NextResponse.json(
      {
        connected: false,
        latencyMs,
        endpointType,
        sslMode,
        channelBinding,
        error: safeError,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
