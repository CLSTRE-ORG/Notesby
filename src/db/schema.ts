// File: src/db/schema.ts
// ============================================================
// Notesby — Relational Database Schema (PostgreSQL)
// Defines users, sessions, siteSettings, notes, and subscribers models.
// ============================================================

import {
  pgTable,
  uuid,
  varchar,
  char,
  text,
  timestamp,
  boolean,
  integer,
  index,
} from 'drizzle-orm/pg-core';

/**
 * Users Table — Authors, Editors, and Administrators
 */
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 50 }).default('admin').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/**
 * Sessions Table — Active Authenticated Web Sessions
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // SHA-256 hash of the cookie token; the raw token is never stored.
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ]
);

/**
 * Site Settings Table — Sovereign Engine Configuration State
 */
export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey().default(1),
  isSetupCompleted: boolean('is_setup_completed').default(false).notNull(),
  siteTitle: varchar('site_title', { length: 255 }).default('Notesby').notNull(),
  authorName: varchar('author_name', { length: 255 }).default('Jane Doe').notNull(),
  authorBio: text('author_bio'),
  authorAvatar: text('author_avatar'),
  siteLogo: text('site_logo'),
  favicon: text('favicon'),
  appleTouchIcon: text('apple_touch_icon'),
  ogImage: text('og_image'),
  copyrightText: text('copyright_text'),
  postBottomCopy: text('post_bottom_copy'),
  aboutText: text('about_text'),
  legalEntityName: varchar('legal_entity_name', { length: 255 }),
  privacyPolicyText: text('privacy_policy_text'),
  termsOfServiceText: text('terms_of_service_text'),
  aiPolicyText: text('ai_policy_text'),
  domain: varchar('domain', { length: 255 }).default('https://example.com'),
  description: text('description'),
  twitterUrl: varchar('twitter_url', { length: 255 }),
  linkedinUrl: varchar('linkedin_url', { length: 255 }),
  githubUrl: varchar('github_url', { length: 255 }),
  contactEmail: varchar('contact_email', { length: 255 }),
  // Analytics & Search Engine Ownership Verification
  googleAnalyticsId: varchar('google_analytics_id', { length: 64 }),
  googleTagManagerId: varchar('google_tag_manager_id', { length: 64 }),
  googleSiteVerificationId: varchar('google_site_verification_id', { length: 255 }),
  bingSiteVerificationId: varchar('bing_site_verification_id', { length: 255 }),
  pinterestVerificationId: varchar('pinterest_verification_id', { length: 255 }),
  yandexVerificationId: varchar('yandex_verification_id', { length: 255 }),
  robotsTxt: text('robots_txt'),
  // Email Subscription Copy
  subscriptionEnabled: boolean('subscription_enabled').default(true),
  subscriptionSectionHeadline: varchar('subscription_section_headline', { length: 255 }),
  subscriptionSectionSubtext: text('subscription_section_subtext'),
  subscriptionSectionCtaLabel: varchar('subscription_section_cta_label', { length: 100 }),
  subscriptionPopupEnabled: boolean('subscription_popup_enabled').default(true),
  subscriptionPopupHeadline: varchar('subscription_popup_headline', { length: 255 }),
  subscriptionPopupSubtext: text('subscription_popup_subtext'),
  subscriptionConfirmedHeadline: varchar('subscription_confirmed_headline', { length: 255 }),
  subscriptionConfirmedSubtext: text('subscription_confirmed_subtext'),
  // Generic Showcase / Promotion Callout
  showcaseEnabled: boolean('showcase_enabled').default(false),
  showcaseEyebrow: varchar('showcase_eyebrow', { length: 100 }),
  showcaseHeadline: varchar('showcase_headline', { length: 255 }),
  showcaseSubtext: text('showcase_subtext'),
  showcaseCtaLabel: varchar('showcase_cta_label', { length: 100 }),
  showcaseCtaUrl: varchar('showcase_cta_url', { length: 500 }),
  showcaseImage: text('showcase_image'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/**
 * Notes Table — Essays, Op-Eds, and Field Notes
 */
export const notes = pgTable(
  'notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    subtitle: text('subtitle'),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    category: varchar('category', { length: 50 }).default('Essays').notNull(),
    content: text('content').default('').notNull(),
    excerpt: text('excerpt').default('').notNull(),
    tags: text('tags').array(),
    status: varchar('status', { length: 20 }).default('draft').notNull(), // 'draft' | 'published' | 'archived'
    readingTime: varchar('reading_time', { length: 50 }).default('1 min read').notNull(),
    coverImage: text('cover_image'),
    coverImageAlt: text('cover_image_alt'),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    publishedAt: timestamp('published_at'),
    hasUnpublishedChanges: boolean('has_unpublished_changes').default(false).notNull(),
    publishedTitle: varchar('published_title', { length: 255 }),
    publishedSubtitle: text('published_subtitle'),
    publishedContent: text('published_content'),
    publishedCategory: varchar('published_category', { length: 50 }),
    publishedCoverImage: text('published_cover_image'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('notes_author_id_idx').on(t.authorId),
    index('notes_status_published_at_idx').on(t.status, t.publishedAt.desc()),
  ]
);

/**
 * Subscribers Table — Email List Opt-ins
 */
export const subscribers = pgTable('subscribers', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  source: varchar('source', { length: 20 }).default('section').notNull(), // 'section' | 'popup'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/**
 * Rate Limits Table — shared, cross-instance request throttling (hashed keys, no PII).
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: char('key', { length: 64 }).primaryKey(),
    count: integer('count').notNull(),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('rate_limits_reset_at_idx').on(table.resetAt)]
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type SiteSettings = typeof siteSettings.$inferSelect;
export type Note = typeof notes.$inferSelect;
export type NewNote = typeof notes.$inferInsert;
export type Subscriber = typeof subscribers.$inferSelect;
export type NewSubscriber = typeof subscribers.$inferInsert;
