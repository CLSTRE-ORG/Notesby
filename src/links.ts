// File: src/links.ts
// ============================================================
// Notesby — Centralized Route & Link Registry
// Single source of truth for all internal navigation routes and external links.
// Eliminates hardcoded URL strings, prevents broken links/typos, and makes
// future refactoring instantaneous and type-safe.
// ============================================================

export const ROUTES = {
  // Public Reader Pages
  HOME: '/',
  ABOUT: '/about',
  TERMS: '/terms',
  PRIVACY: '/privacy',
  AI_POLICY: '/ai-policy',
  RSS: '/rss.xml',
  NOTE: (slug: string) => `/notes/${slug}/`,
  SUBSCRIBE_CONFIRMED: '/subscribe/confirmed',

  // Sovereign Studio & Admin
  ADMIN: {
    ROOT: '/admin',
    LOGIN: '/admin/login',
    SETTINGS: '/admin/settings',
    SETTINGS_IDENTITY: '/admin/settings/identity',
    SETTINGS_PWA: '/admin/settings/pwa',
    SETTINGS_READING: '/admin/settings/reading',
    SETTINGS_LEGAL: '/admin/settings/legal',
    SETTINGS_SEO: '/admin/settings/seo',
    SETTINGS_ANALYTICS: '/admin/settings/analytics',
    SETTINGS_SUBSCRIPTION: '/admin/settings/subscription',
    SETUP: '/admin/setup',
    RESET_PASSWORD: '/admin/reset-password',
    EDITOR: '/admin/editor',
    EDIT_NOTE: (id: string | number) => `/admin/editor/${id}`,
  },

  // API Endpoints
  API: {
    LOGIN: '/api/auth/login',
    LOGOUT: '/api/auth/logout',
    SETTINGS: '/api/settings',
    NOTES: '/api/notes',
    NOTE: (id: string | number) => `/api/notes/${id}`,
    PUBLISH_NOTE: (id: string | number) => `/api/notes/${id}/publish`,
    UPLOAD: '/api/upload',
    SUBSCRIBE: '/api/subscribe',
    SUBSCRIBERS: '/api/subscribers',
    SUBSCRIBERS_EXPORT: '/api/subscribers/export',
  },
} as const;

export const EXTERNAL_LINKS = {
  CLSTRE: 'https://clstre.com',
  AUTHOR: 'https://clstre.com',
  REPOSITORY: 'https://github.com/CLSTRE-ORG/Notesby',
  ISSUES: 'https://github.com/CLSTRE-ORG/Notesby/issues',
  SUPPORT_EMAIL: 'mailto:support@clstre.com',
} as const;
