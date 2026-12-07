import { neon } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as schema from './schema';

export type Database = NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __identityNeonDb?: Database;
};

/**
 * Reads DATABASE_URL strictly from environment variables.
 * Throws an actionable error if unset at runtime.
 */
export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Configure your Neon PostgreSQL connection string in .env.local or your deployment environment.'
    );
  }
  return url;
}

/**
 * Creates a Drizzle ORM client bound to Neon Serverless PostgreSQL.
 */
export function createDb(connectionString: string = getDatabaseUrl()): Database {
  const client = neon(connectionString);
  return drizzle(client, { schema });
}

/**
 * Returns a cached Drizzle client instance (reused across Next.js hot reloads).
 */
export function getDb(): Database {
  if (!globalForDb.__identityNeonDb) {
    globalForDb.__identityNeonDb = createDb();
  }
  return globalForDb.__identityNeonDb;
}

/**
 * Lazy proxy export so importing `db` never fails during Next.js static builds
 * when DATABASE_URL is only injected at runtime.
 */
export const db: Database = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

/**
 * Executes a lightweight connectivity check against Neon PostgreSQL.
 */
export async function verifyDatabaseConnection(): Promise<{
  connected: boolean;
  serverTime: string;
}> {
  const database = getDb();
  const result = await database.execute(
    sql`SELECT now()::text AS server_time`
  );
  const firstRow = result.rows[0] as { server_time?: string } | undefined;
  return {
    connected: true,
    serverTime: firstRow?.server_time ?? new Date().toISOString(),
  };
}

export * from './schema';
