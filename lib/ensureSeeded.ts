import { sql } from 'drizzle-orm';
import { db, users } from '@/db';
import { runSeed } from '@/db/seed';

const globalForSeed = globalThis as unknown as {
  __identitySeedChecked?: boolean;
  __identitySeedPromise?: Promise<void>;
};

/**
 * Ensures the Neon PostgreSQL `users` table has initial seed records if empty.
 * Runs at most once per server lifecycle and deduplicates concurrent callers.
 */
export async function ensureInitialSeed(): Promise<void> {
  if (globalForSeed.__identitySeedChecked) {
    return;
  }

  if (!globalForSeed.__identitySeedPromise) {
    globalForSeed.__identitySeedPromise = (async () => {
      const result = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      const userCount = result[0]?.count ?? 0;

      if (userCount === 0) {
        await runSeed();
      }

      globalForSeed.__identitySeedChecked = true;
    })().catch((err) => {
      // Allow a subsequent request to retry if DB was momentarily unavailable
      globalForSeed.__identitySeedPromise = undefined;
      throw err;
    });
  }

  return globalForSeed.__identitySeedPromise;
}
