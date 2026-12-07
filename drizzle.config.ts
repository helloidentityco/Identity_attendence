import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Load local overrides first, then fallback to .env
loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });

export default defineConfig({
  schema: './db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
