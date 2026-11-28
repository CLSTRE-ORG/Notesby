// File: src/lib/settings.ts
// ============================================================
// Notesby — Sovereign Settings Resolver & Repository
// Loads configuration from PostgreSQL with graceful fallbacks
// to notes.config.ts defaults and enforces platform invariants.
// ============================================================

import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { siteSettings, type SiteSettings } from '@/db/schema';
import { notesConfig } from '@config';

export const LOCKED_COLOPHON_TEXT =
  'Built with Notesby — an open-source static publishing engine by CLSTRE.';

export const DEFAULT_AI_POLICY =
  'This publication strictly prohibits the unauthorized scraping, harvesting, or ingestion of our essays, notes, and research for training artificial intelligence models or generative AI systems without prior explicit written license.';

export const DEFAULT_BRAND_MARK = '/images/notesby-mark.png';
export const DEFAULT_SITE_LOGO_LIGHT = DEFAULT_BRAND_MARK;
export const DEFAULT_SITE_LOGO_DARK = DEFAULT_BRAND_MARK;

export function buildDefaultRobotsTxt(domain: string): string {
  const cleanDomain = (domain || 'https://example.com').trim().replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    // Media is served through /api/media; crawlers need it to index note images and OG previews.
    'Allow: /api/media/',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /setup',
    'Disallow: /login',
    'Disallow: /subscribe/',
    '',
    `Sitemap: ${cleanDomain}/sitemap.xml`,
  ].join('\n');
}

export interface ResolvedSiteSettings {
  siteTitle: string;
  authorName: string;
  authorBio: string;
  authorAvatar: string;
  siteLogo: string;
  siteLogoDark: string;
  customLogo: string | null;
  favicon: string;
  appleTouchIcon: string;
  ogImage: string;
  copyrightText: string;
  colophonText: string;
  postBottomCopy: string;
  aboutText: string;
  legalEntityName: string;
  privacyPolicyText: string | null;
  termsOfServiceText: string | null;
  aiPolicyText: string;
  domain: string;
  description: string;
  twitterUrl: string;
  linkedinUrl: string;
  githubUrl: string;
  contactEmail: string;
  // Analytics & Search Engine Ownership Verification
  googleAnalyticsId: string;
  googleTagManagerId: string;
  googleSiteVerificationId: string;
  bingSiteVerificationId: string;
  pinterestVerificationId: string;
  yandexVerificationId: string;
  robotsTxt: string;
  resolvedRobotsTxt: string;
  // Email Subscription
  subscriptionEnabled: boolean;
  subscriptionSectionHeadline: string;
  subscriptionSectionSubtext: string;
  subscriptionSectionCtaLabel: string;
  subscriptionPopupEnabled: boolean;
  subscriptionPopupHeadline: string;
  subscriptionPopupSubtext: string;
  subscriptionConfirmedHeadline: string;
  subscriptionConfirmedSubtext: string;
  // Generic Showcase / Promotion Callout
  showcaseEnabled: boolean;
  showcaseEyebrow: string;
  showcaseHeadline: string;
  showcaseSubtext: string;
  showcaseCtaLabel: string;
  showcaseCtaUrl: string;
  showcaseImage: string;
  showcaseImageAlt: string;
}

async function loadSettingsRow(): Promise<SiteSettings | null> {
  try {
    const [row] = await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1);
    return row ?? null;
  } catch (err) {
    console.warn(
      '[Notesby] Warning: Could not query site_settings from database, using config fallbacks:',
      err
    );
    return null;
  }
}

export async function getSiteSettings(): Promise<ResolvedSiteSettings> {
  return resolveSiteSettings(await loadSettingsRow());
}

/** Free-text copy fields that fall back to built-in defaults and are shown as placeholders when unset. */
const EDITABLE_COPY_KEYS = [
  'subscriptionSectionHeadline',
  'subscriptionSectionSubtext',
  'subscriptionSectionCtaLabel',
  'subscriptionPopupHeadline',
  'subscriptionPopupSubtext',
  'subscriptionConfirmedHeadline',
  'subscriptionConfirmedSubtext',
  'showcaseEyebrow',
  'showcaseHeadline',
  'showcaseSubtext',
  'showcaseCtaLabel',
  'showcaseCtaUrl',
] as const satisfies readonly (keyof ResolvedSiteSettings & keyof SiteSettings)[];

/**
 * Settings for the admin form: `values` holds only what the owner actually saved (empty
 * for unset copy fields), while `defaults` holds the fallbacks to render as placeholders.
 */
export async function getSettingsForEditing(): Promise<{
  values: ResolvedSiteSettings;
  defaults: ResolvedSiteSettings;
}> {
  const row = await loadSettingsRow();
  const values = resolveSiteSettings(row);
  for (const key of EDITABLE_COPY_KEYS) {
    values[key] = row?.[key] ?? '';
  }
  return { values, defaults: resolveSiteSettings(null) };
}

function resolveSiteSettings(dbSettings: SiteSettings | null): ResolvedSiteSettings {
  const currentYear = new Date().getFullYear();
  const defaultEntity = dbSettings?.authorName || notesConfig.authorName || 'Notesby Publisher';
  const rawLogo = dbSettings?.siteLogo ? dbSettings.siteLogo.trim() : '';
  const customLogo = rawLogo !== '' ? rawLogo : null;
  const siteLogo = customLogo || notesConfig.siteLogo || DEFAULT_SITE_LOGO_LIGHT;
  const siteLogoDark = customLogo || notesConfig.siteLogoDark || DEFAULT_SITE_LOGO_DARK;
  // Settings value wins; otherwise the deployment's PUBLIC_SITE_URL (if it is a real public URL);
  // otherwise the placeholder from notes.config.ts.
  const envSiteUrl = (process.env.PUBLIC_SITE_URL || '').trim();
  const usableEnvSiteUrl =
    /^https?:\/\//i.test(envSiteUrl) && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(envSiteUrl)
      ? envSiteUrl.replace(/\/+$/, '')
      : '';
  const dbDomain = dbSettings?.domain?.trim() || '';
  const resolvedDomain =
    (dbDomain && !/^https?:\/\/(www\.)?example\.com\/?$/i.test(dbDomain) ? dbDomain : '') ||
    usableEnvSiteUrl ||
    dbDomain ||
    notesConfig.domain;
  const customRobotsTxt = dbSettings?.robotsTxt ? dbSettings.robotsTxt.trim() : '';

  return {
    siteTitle: dbSettings?.siteTitle || notesConfig.siteTitle,
    authorName: dbSettings?.authorName || notesConfig.authorName,
    authorBio: dbSettings?.authorBio || notesConfig.authorBio,
    authorAvatar: dbSettings?.authorAvatar || notesConfig.authorAvatar || '',
    siteLogo,
    siteLogoDark,
    customLogo,
    favicon: dbSettings?.favicon || notesConfig.favicon || DEFAULT_BRAND_MARK,
    appleTouchIcon:
      dbSettings?.appleTouchIcon || customLogo || notesConfig.appleTouchIcon || DEFAULT_BRAND_MARK,
    ogImage: dbSettings?.ogImage || notesConfig.ogImage || DEFAULT_BRAND_MARK,
    copyrightText:
      dbSettings?.copyrightText ||
      `© ${currentYear} ${dbSettings?.legalEntityName || defaultEntity}. All rights reserved.`,
    colophonText: LOCKED_COLOPHON_TEXT,
    postBottomCopy: dbSettings?.postBottomCopy || dbSettings?.authorBio || notesConfig.authorBio,
    aboutText:
      dbSettings?.aboutText ||
      `Welcome to **${dbSettings?.siteTitle || notesConfig.siteTitle}**, a personal space for essays, working notes, and considered perspectives.`,
    legalEntityName: dbSettings?.legalEntityName || defaultEntity,
    privacyPolicyText: dbSettings?.privacyPolicyText || null,
    termsOfServiceText: dbSettings?.termsOfServiceText || null,
    aiPolicyText: dbSettings?.aiPolicyText || DEFAULT_AI_POLICY,
    domain: resolvedDomain,
    description: dbSettings?.description || notesConfig.description,
    twitterUrl: dbSettings?.twitterUrl || notesConfig.socials.twitter || 'https://x.com',
    linkedinUrl: dbSettings?.linkedinUrl || notesConfig.socials.linkedin || 'https://linkedin.com',
    githubUrl: dbSettings?.githubUrl || notesConfig.socials.github || '',
    contactEmail: dbSettings?.contactEmail || notesConfig.socials.email || 'hello@example.com',
    // Analytics & Search Engine Ownership Verification
    googleAnalyticsId: dbSettings?.googleAnalyticsId || '',
    googleTagManagerId: dbSettings?.googleTagManagerId || '',
    googleSiteVerificationId: dbSettings?.googleSiteVerificationId || '',
    bingSiteVerificationId: dbSettings?.bingSiteVerificationId || '',
    pinterestVerificationId: dbSettings?.pinterestVerificationId || '',
    yandexVerificationId: dbSettings?.yandexVerificationId || '',
    robotsTxt: customRobotsTxt,
    resolvedRobotsTxt: customRobotsTxt || buildDefaultRobotsTxt(resolvedDomain),
    // Email Subscription
    subscriptionEnabled:
      dbSettings?.subscriptionEnabled ?? notesConfig.emailSubscription?.enabled ?? true,
    subscriptionSectionHeadline:
      dbSettings?.subscriptionSectionHeadline ||
      notesConfig.emailSubscription?.sectionHeadline ||
      'Stay in the loop.',
    subscriptionSectionSubtext:
      dbSettings?.subscriptionSectionSubtext ||
      notesConfig.emailSubscription?.sectionSubtext ||
      'No noise. Just essays and ideas worth reading — straight to your inbox.',
    subscriptionSectionCtaLabel:
      dbSettings?.subscriptionSectionCtaLabel ||
      notesConfig.emailSubscription?.sectionCtaLabel ||
      'Subscribe',
    subscriptionPopupEnabled:
      dbSettings?.subscriptionPopupEnabled ?? notesConfig.emailSubscription?.popupEnabled ?? true,
    subscriptionPopupHeadline:
      dbSettings?.subscriptionPopupHeadline ||
      notesConfig.emailSubscription?.popupHeadline ||
      'Before you go…',
    subscriptionPopupSubtext:
      dbSettings?.subscriptionPopupSubtext ||
      notesConfig.emailSubscription?.popupSubtext ||
      'Get the next essay delivered to your inbox.',
    subscriptionConfirmedHeadline:
      dbSettings?.subscriptionConfirmedHeadline ||
      notesConfig.emailSubscription?.confirmedHeadline ||
      "You're in.",
    subscriptionConfirmedSubtext:
      dbSettings?.subscriptionConfirmedSubtext ||
      notesConfig.emailSubscription?.confirmedSubtext ||
      'The next essay lands in your inbox. Follow along on social.',
    // Generic Showcase / Promotion Callout
    showcaseEnabled: dbSettings?.showcaseEnabled ?? notesConfig.showcase?.enabled ?? true,
    showcaseEyebrow: dbSettings?.showcaseEyebrow || notesConfig.showcase?.eyebrow || 'Featured',
    showcaseHeadline:
      dbSettings?.showcaseHeadline ||
      notesConfig.showcase?.headline ||
      'Showcase Your *Work* and *Projects*.',
    showcaseSubtext:
      dbSettings?.showcaseSubtext ||
      notesConfig.showcase?.subtext ||
      'Highlight your products, featured essays, client services, or latest releases. Fully customizable from your publication settings.',
    showcaseCtaLabel:
      dbSettings?.showcaseCtaLabel || notesConfig.showcase?.ctaLabel || 'Learn More →',
    showcaseCtaUrl:
      dbSettings?.showcaseCtaUrl || notesConfig.showcase?.ctaUrl || 'https://example.com',
    showcaseImage: (() => {
      const raw = dbSettings?.showcaseImage?.trim();
      if (raw && raw !== '/images/showcase-graphic.svg') return raw;
      return notesConfig.showcase?.image || '/images/showcase-placeholder.svg';
    })(),
    showcaseImageAlt: notesConfig.showcase?.imageAlt || 'Showcase Feature',
  };
}
