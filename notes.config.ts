// File: notes.config.ts
// ============================================================
// Notesby — Publication Configuration
// Global configuration for author identity, metadata, and nav.
// ============================================================

import { ROUTES, EXTERNAL_LINKS } from '@/links';

export interface CategoryConfig {
  name: string;
  description?: string;
}

export interface NotesConfig {
  siteTitle: string;
  authorName: string;
  authorBio: string;
  authorAvatar?: string;
  siteLogo?: string;
  siteLogoDark?: string;
  favicon?: string;
  appleTouchIcon?: string;
  ogImage?: string;
  domain: string;
  description: string;
  repository?: string;
  categories?: CategoryConfig[];
  socials: {
    github?: string;
    twitter?: string;
    linkedin?: string;
    email?: string;
  };
  navLinks: {
    label: string;
    href: string;
    external?: boolean;
    isRss?: boolean;
  }[];
  footer: {
    copyrightText: string;
    poweredByText: string;
  };
  emailSubscription?: {
    enabled?: boolean;
    sectionHeadline?: string;
    sectionSubtext?: string;
    sectionCtaLabel?: string;
    sectionPlaceholder?: string;
    popupEnabled?: boolean;
    popupHeadline?: string;
    popupSubtext?: string;
    popupCtaLabel?: string;
    popupDismissLabel?: string;
    confirmedHeadline?: string;
    confirmedSubtext?: string;
  };
  showcase?: {
    enabled?: boolean;
    eyebrow?: string;
    headline?: string;
    subtext?: string;
    ctaLabel?: string;
    ctaUrl?: string;
    image?: string;
    imageAlt?: string;
  };
}

export const notesConfig: NotesConfig = {
  siteTitle: 'Notesby',
  authorName: 'Jane Doe',
  authorBio: 'Writer and researcher. Exploring ideas, culture, and long-form writing.',
  authorAvatar: '',
  siteLogo: '/images/notesby-mark.png',
  siteLogoDark: '/images/notesby-mark.png',
  favicon: '/images/notesby-mark.png',
  appleTouchIcon: '/images/notesby-mark.png',
  ogImage: '/images/notesby-mark.png',
  domain: 'https://example.com',
  description: 'A personal publication featuring essays, op-eds, and field notes.',
  repository: EXTERNAL_LINKS.REPOSITORY,
  // Primary Content Categories displayed across sliders and feeds
  categories: [
    {
      name: 'Essays',
      description: 'Long-form pieces, in-depth research, and detailed explorations.',
    },
    {
      name: 'Op-Eds',
      description: 'Commentary, critiques, and opinion pieces on current topics.',
    },
    {
      name: 'Field Notes',
      description: 'Brief thoughts, working logs, and everyday observations.',
    },
  ],
  socials: {
    github: EXTERNAL_LINKS.REPOSITORY,
    twitter: 'https://x.com',
    linkedin: 'https://linkedin.com',
    email: 'hello@example.com',
  },
  navLinks: [
    { label: 'Notes', href: ROUTES.HOME },
    { label: 'About', href: ROUTES.ABOUT },
    { label: 'RSS', href: ROUTES.RSS, isRss: true },
    { label: 'CLSTRE ↗', href: EXTERNAL_LINKS.CLSTRE, external: true },
  ],
  footer: {
    copyrightText: `© ${new Date().getFullYear()} Jane Doe. All rights reserved.`,
    poweredByText: 'Built with Notesby, an open-source static publishing engine by CLSTRE.',
  },
  emailSubscription: {
    enabled: true,
    sectionHeadline: 'Stay in the loop.',
    sectionSubtext:
      'No noise. Just essays, field notes, and ideas worth reading — straight to your inbox.',
    sectionCtaLabel: 'Subscribe',
    sectionPlaceholder: 'Your email address',
    popupEnabled: true,
    popupHeadline: 'Before you go…',
    popupSubtext: 'Get the next essay delivered to your inbox. Join readers who think deeply.',
    popupCtaLabel: 'Yes, subscribe me',
    popupDismissLabel: 'No thanks',
    confirmedHeadline: "You're in.",
    confirmedSubtext: 'The next essay lands in your inbox. Follow along on social in the meantime.',
  },
  showcase: {
    enabled: true,
    eyebrow: 'Featured',
    headline: 'Showcase Your *Work* and *Projects*.',
    subtext:
      'Highlight your products, featured essays, client services, or latest releases. Fully customizable from your publication settings.',
    ctaLabel: 'Learn More →',
    ctaUrl: 'https://example.com',
    image: '/images/showcase-placeholder.svg',
    imageAlt: 'Showcase Feature',
  },
};
