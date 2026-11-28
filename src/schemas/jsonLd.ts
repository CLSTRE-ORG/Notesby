// File: src/schemas/jsonLd.ts
// ============================================================
// Notesby — Structured Data Schemas (JSON-LD)
// Schema.org compliant structured data for WebSite and BlogPosting.
// ============================================================

import { notesConfig } from '@config';

export interface JsonLdSiteContext {
  siteTitle?: string;
  authorName?: string;
  domain?: string;
  description?: string;
  siteLogo?: string;
}

export interface JsonLdOptions extends JsonLdSiteContext {
  title: string;
  description: string;
  canonicalUrl: string;
  resolvedOgImage?: string;
  isEssay?: boolean;
  pubDate?: Date | string;
  updatedDate?: Date | string;
  keywords?: string[] | string;
}

/**
 * Generate JSON-LD schema for website home and index views.
 */
export function generateWebsiteSchema(site?: JsonLdSiteContext) {
  const siteTitle = site?.siteTitle || notesConfig.siteTitle;
  const domain = (site?.domain || notesConfig.domain).replace(/\/+$/, '');
  const description = site?.description || notesConfig.description;
  const authorName = site?.authorName || notesConfig.authorName;

  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteTitle,
    url: domain,
    description,
    author: {
      '@type': 'Person',
      name: authorName,
      url: `${domain}/about`,
    },
  };
}

/**
 * Generate JSON-LD schema for essays and note publications.
 */
export function generateArticleSchema(options: JsonLdOptions) {
  const {
    title,
    description,
    canonicalUrl,
    resolvedOgImage,
    pubDate,
    updatedDate,
    keywords,
    siteTitle: optSiteTitle,
    authorName: optAuthorName,
    domain: optDomain,
    siteLogo,
  } = options;

  const siteTitle = optSiteTitle || notesConfig.siteTitle;
  const authorName = optAuthorName || notesConfig.authorName;
  const domain = (optDomain || notesConfig.domain).replace(/\/+$/, '');

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: title,
    description: description,
    url: canonicalUrl,
    datePublished: pubDate ? new Date(pubDate).toISOString() : undefined,
    dateModified: updatedDate
      ? new Date(updatedDate).toISOString()
      : pubDate
        ? new Date(pubDate).toISOString()
        : undefined,
    image: resolvedOgImage,
    keywords: Array.isArray(keywords) ? keywords.join(', ') : keywords,
    author: {
      '@type': 'Person',
      name: authorName,
      url: `${domain}/about`,
    },
    publisher: {
      '@type': 'Organization',
      name: siteTitle,
      url: domain,
      logo: siteLogo || resolvedOgImage,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  };
}

/**
 * Generate context-sensitive JSON-LD structured data.
 */
export function generateJsonLd(options: JsonLdOptions) {
  return options.isEssay ? generateArticleSchema(options) : generateWebsiteSchema(options);
}
