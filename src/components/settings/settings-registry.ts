// File: src/components/settings/settings-registry.ts
// ============================================================
// Notesby — Settings Sections Registry
// Single source of truth for settings index cards, dropdown
// navigation, breadcrumbs, and individual settings pages.
// ============================================================

import { ROUTES } from '@/links';
import type { IconName } from '@/types/icon';

export type SettingsSectionId =
  'identity' | 'pwa' | 'reading' | 'legal' | 'seo' | 'analytics' | 'subscription';

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  href: string;
  icon: IconName;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionMeta[] = [
  {
    id: 'identity',
    title: 'Identity & Header Branding',
    shortTitle: 'Identity & Branding',
    badge: 'IDENTITY',
    description: 'Author name, publication title, short bio, profile avatar, and site logo mark.',
    href: ROUTES.ADMIN.SETTINGS_IDENTITY,
    icon: 'user',
  },
  {
    id: 'pwa',
    title: 'PWA & Web App Icons',
    shortTitle: 'PWA & Icons',
    badge: 'WEB APP',
    description: 'Browser favicon, mobile home screen icon, and dynamic Web App Manifest.',
    href: ROUTES.ADMIN.SETTINGS_PWA,
    icon: 'cloud',
  },
  {
    id: 'reading',
    title: 'Reading & Post Experience',
    shortTitle: 'Reading Experience',
    badge: 'EDITORIAL',
    description: 'Post footer sign-offs, reader call-to-actions, and About page introduction.',
    href: ROUTES.ADMIN.SETTINGS_READING,
    icon: 'book-open',
  },
  {
    id: 'legal',
    title: 'Legal, Copyright & Policies',
    shortTitle: 'Legal & Policies',
    badge: 'COMPLIANCE',
    description:
      'Legal entity name, copyright notice, Privacy Policy, Terms, and AI crawler policy.',
    href: ROUTES.ADMIN.SETTINGS_LEGAL,
    icon: 'shield-check',
  },
  {
    id: 'seo',
    title: 'SEO & Social Profiles',
    shortTitle: 'SEO & Social',
    badge: 'DISCOVERY',
    description: 'Canonical domain URL, meta description, contact email, and public social links.',
    href: ROUTES.ADMIN.SETTINGS_SEO,
    icon: 'search',
  },
  {
    id: 'analytics',
    title: 'Analytics & Search Engines',
    shortTitle: 'Analytics & Verifications',
    badge: 'TRACKING & VERIFICATION',
    description:
      'Google Analytics (GA4), Google Tag Manager, Search Console, Bing, Pinterest, Yandex verification, and robots.txt.',
    href: ROUTES.ADMIN.SETTINGS_ANALYTICS,
    icon: 'zap',
  },
  {
    id: 'subscription',
    title: 'Email Subscription',
    shortTitle: 'Email Subscription',
    badge: 'AUDIENCE',
    description: 'Inline subscribe box, exit-intent popup toggles, and confirmation page copy.',
    href: ROUTES.ADMIN.SETTINGS_SUBSCRIPTION,
    icon: 'mail',
  },
] as const;

export function getSettingsSection(id: SettingsSectionId): SettingsSectionMeta {
  const section = SETTINGS_SECTIONS.find((item) => item.id === id);
  if (!section) {
    throw new Error(`Unknown settings section: ${id}`);
  }
  return section;
}
