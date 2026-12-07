import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { migrate } from 'drizzle-orm/neon-http/migrator';
import { createDb, getDatabaseUrl } from './index';

export async function runMigrations(): Promise<{
  migrationsFolder: string;
  applied: boolean;
}> {
  loadEnv({ path: '.env.local' });
  loadEnv({ path: '.env' });

  const databaseUrl = getDatabaseUrl();
  const db = createDb(databaseUrl);
  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

  console.log('Running Drizzle migrations from ./drizzle...');
  await migrate(db, { migrationsFolder });
  console.log('Database migrations applied successfully.');

  return { migrationsFolder, applied: true };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  /db[\\/]migrate\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectCli) {
  runMigrations().catch((error) => {
    console.error(
      'Migration failed:',
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
