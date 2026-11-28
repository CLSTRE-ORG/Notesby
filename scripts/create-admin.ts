// File: scripts/create-admin.ts
// ============================================================
// Notesby — Idempotent Admin Bootstrap Script
// Ensures a local or production admin user exists using ADMIN_EMAIL
// and ADMIN_PASSWORD from .env. Safe to run repeatedly.
// Usage:
//   pnpm run db:create-admin
//   pnpm run db:create-admin -- --reset
// ============================================================

import { eq } from 'drizzle-orm';
import { db, client, ensureSchema } from '@/db';
import { users, sessions, siteSettings } from '@/db/schema';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { validatePassword } from '@/lib/password-policy';

async function main() {
  await ensureSchema();

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD?.trim();
  const adminName = process.env.ADMIN_NAME?.trim() || 'Admin';
  const resetRequested =
    process.env.ADMIN_RESET_PASSWORD === 'true' || process.argv.includes('--reset');

  if (!adminEmail || !adminPassword) {
    console.log(
      'ℹ️  ADMIN_EMAIL or ADMIN_PASSWORD not set in .env — skipping CLI admin bootstrap.'
    );
    console.log('👉 Complete onboarding in the browser at: http://localhost:4330/admin/setup');
    return;
  }

  // The password policy applies only when a password is actually being set, so an existing
  // admin with an older, shorter password is never broken by a routine `pnpm db:init`.
  const rejectWeakPassword = (): boolean => {
    const passwordError = validatePassword(adminPassword);
    if (!passwordError) return false;
    console.error(`❌ Error: ADMIN_PASSWORD rejected. ${passwordError}`);
    process.exitCode = 1;
    return true;
  };

  const [existingUser] = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);

  if (existingUser) {
    const matchesEnvPassword = await verifyPassword(adminPassword, existingUser.passwordHash);

    if (matchesEnvPassword) {
      console.log(`✅ Admin user (${existingUser.email}) already exists and matches .env.`);
    } else if (resetRequested) {
      if (rejectWeakPassword()) return;
      const passwordHash = await hashPassword(adminPassword);
      await db
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(users.id, existingUser.id));
      await db.delete(sessions).where(eq(sessions.userId, existingUser.id));
      console.log(`✅ Admin password synced from .env for ${existingUser.email}.`);
    } else {
      console.log(
        `✅ Admin user (${existingUser.email}) already exists. Password left untouched (run with --reset or ADMIN_RESET_PASSWORD=true to sync from .env).`
      );
    }
  } else {
    if (rejectWeakPassword()) return;
    const passwordHash = await hashPassword(adminPassword);
    await db.insert(users).values({
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: 'admin',
    });
    console.log(`✅ Created admin user: ${adminName} (${adminEmail})`);
  }

  // Ensure site_settings row exists and marks setup complete
  const [existingSettings] = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.id, 1))
    .limit(1);

  if (!existingSettings) {
    await db.insert(siteSettings).values({
      id: 1,
      isSetupCompleted: true,
      siteTitle: 'Notesby',
      authorName: existingUser?.name || adminName,
    });
  } else if (!existingSettings.isSetupCompleted) {
    await db
      .update(siteSettings)
      .set({ isSetupCompleted: true, updatedAt: new Date() })
      .where(eq(siteSettings.id, 1));
  }

  console.log('👉 Sign in at: http://localhost:4330/admin/login');
}

main()
  .catch((err) => {
    console.error('❌ Admin bootstrap failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
