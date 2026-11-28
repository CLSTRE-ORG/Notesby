// File: scripts/demo.ts
// ============================================================
// Notesby — Demo Database Builder
// Creates (or resets) a SEPARATE local database filled with fictional
// sample content: ideal for documentation screenshots and trying the
// portal without touching real data.
//
// Usage:  pnpm run demo:setup
// Then:   DATABASE_URL=<printed url> npx astro dev --port 4331
//
// Safety: only ever creates/wipes a database whose name ends in "_demo",
// and refuses non-local database hosts unless --allow-remote is passed.
// ============================================================

import 'dotenv/config';
import path from 'node:path';
import postgres from 'postgres';
import readingTime from 'reading-time';
import { DEMO_ADMIN, DEMO_NOTES, DEMO_SETTINGS, DEMO_SUBSCRIBERS } from './demo-content';

const DAY_MS = 24 * 60 * 60 * 1000;
const baseUrl =
  process.env.DEMO_BASE_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://notesby:notesby@127.0.0.1:5432/notesby';
const demoDbName = process.env.DEMO_DB_NAME || 'notesby_demo';

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'note'
  );
}

async function createDemoDatabase(): Promise<string> {
  if (!/^[a-z0-9]+(_[a-z0-9]+)*_demo$/.test(demoDbName)) {
    throw new Error(`Refusing to use database "${demoDbName}": the name must end with "_demo".`);
  }
  const base = new URL(baseUrl);
  const isLocal = ['127.0.0.1', 'localhost', '::1', '[::1]', 'host.docker.internal'].includes(
    base.hostname
  );
  if (!isLocal && !process.argv.includes('--allow-remote')) {
    throw new Error(
      `Refusing to create a demo database on non-local host "${base.hostname}". ` +
        'Demo data is for local use. Pass --allow-remote only if you are certain.'
    );
  }

  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.search = '';
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  try {
    const exists = await admin`SELECT 1 FROM pg_database WHERE datname = ${demoDbName}`;
    if (exists.length === 0) {
      await admin.unsafe(`CREATE DATABASE "${demoDbName}"`);
      console.log(`📦 Created database "${demoDbName}".`);
    } else {
      console.log(`♻️  Reusing database "${demoDbName}" (contents will be reset).`);
    }
  } finally {
    await admin.end();
  }

  const demoUrl = new URL(baseUrl);
  demoUrl.pathname = `/${demoDbName}`;
  demoUrl.search = '';
  return demoUrl.toString();
}

async function main() {
  console.log('\n🎬 Notesby demo database builder\n');
  const demoUrl = await createDemoDatabase();

  // Point the shared DB client at the demo database BEFORE importing it.
  process.env.DATABASE_URL = demoUrl;
  const { db, client } = await import('@/db');
  const { migrate } = await import('drizzle-orm/postgres-js/migrator');
  const { sql } = await import('drizzle-orm');
  const { users, siteSettings, notes, subscribers } = await import('@/db/schema');
  const { hashPassword } = await import('@/lib/auth');

  try {
    await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });

    // Defensive: this is the demo database; reset it to a known state.
    await db.execute(
      sql`TRUNCATE TABLE notes, subscribers, sessions, rate_limits, users, site_settings RESTART IDENTITY CASCADE`
    );

    const [admin] = await db
      .insert(users)
      .values({
        name: DEMO_ADMIN.name,
        email: DEMO_ADMIN.email,
        passwordHash: await hashPassword(DEMO_ADMIN.password),
        role: 'admin',
      })
      .returning();

    await db.insert(siteSettings).values({ id: 1, isSetupCompleted: true, ...DEMO_SETTINGS });

    const now = Date.now();
    for (const n of DEMO_NOTES) {
      const publishedAt =
        n.publishedDaysAgo !== undefined ? new Date(now - n.publishedDaysAgo * DAY_MS) : null;
      const published = publishedAt !== null;
      // For "unpublished changes" demos the live snapshot is the content before the edit.
      const liveContent = n.hasUnpublishedChanges
        ? n.content.split('## The updated section')[0].trim()
        : n.content;

      await db.insert(notes).values({
        title: n.title,
        subtitle: n.subtitle ?? null,
        slug: slugify(n.title),
        category: n.category,
        content: n.content,
        excerpt: n.excerpt,
        tags: n.tags,
        status: published ? 'published' : 'draft',
        readingTime: readingTime(n.content).text,
        authorId: admin.id,
        publishedAt,
        hasUnpublishedChanges: Boolean(n.hasUnpublishedChanges),
        publishedTitle: published ? n.title : null,
        publishedSubtitle: published ? (n.subtitle ?? null) : null,
        publishedContent: published ? liveContent : null,
        publishedCategory: published ? n.category : null,
        createdAt: new Date((publishedAt?.getTime() ?? now) - DAY_MS),
        updatedAt: n.hasUnpublishedChanges
          ? new Date(now)
          : (publishedAt ?? new Date(now - 2 * 60 * 60 * 1000)),
      });
    }

    await db.insert(subscribers).values(
      DEMO_SUBSCRIBERS.map((s) => ({
        email: s.email,
        source: s.source,
        createdAt: new Date(now - s.daysAgo * DAY_MS),
      }))
    );

    const publishedCount = DEMO_NOTES.filter((n) => n.publishedDaysAgo !== undefined).length;
    console.log(
      `✅ Seeded ${DEMO_NOTES.length} notes (${publishedCount} published), ` +
        `${DEMO_SUBSCRIBERS.length} subscribers, 1 admin.\n`
    );
    console.log('Run the demo site (keeps your real dev server untouched):\n');
    console.log(`  DATABASE_URL="${demoUrl}" npx astro dev --port 4331\n`);
    console.log('Then sign in at http://localhost:4331/admin/login with:');
    console.log(`  email:    ${DEMO_ADMIN.email}`);
    console.log(`  password: ${DEMO_ADMIN.password}\n`);
    console.log('Re-run this command any time to reset the demo to a clean state.\n');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('❌ Demo setup failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
