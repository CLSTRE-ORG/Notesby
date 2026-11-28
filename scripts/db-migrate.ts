// File: scripts/db-migrate.ts
// ============================================================
// Notesby — Resilient Drizzle Migration Runner
// Applies SQL migrations from ./drizzle using the shared Postgres
// client (supporting Cloud SQL sockets and clean quiet logging).
// ============================================================

import path from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db, client } from '@/db';

async function main() {
  const migrationsFolder = path.join(process.cwd(), 'drizzle');
  console.log('🗄️  Applying Notesby database migrations...');
  await migrate(db, { migrationsFolder });
  console.log('✅ Database migrations applied cleanly.');
}

main()
  .catch((err) => {
    console.error('❌ Database migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
