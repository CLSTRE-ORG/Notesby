// File: src/pages/api/settings.ts
// ============================================================
// Notesby — Publication Settings API Endpoint
// GET: Fetch resolved site settings | PUT: Update site settings
// ============================================================

import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { siteSettings, users } from '@/db/schema';
import { getSiteSettings } from '@/lib/settings';
import {
  extractMeasurementId,
  extractGtmId,
  extractVerificationToken,
  isValidGaId,
  isValidGtmId,
} from '@/lib/analytics';
import {
  json,
  unauthorized,
  serverError,
  readJsonObject,
  isSafeUrl,
  EMAIL_REGEX,
} from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return unauthorized();
  try {
    const settings = await getSiteSettings();
    return json({ success: true, settings }, 200, { 'Cache-Control': 'no-store' });
  } catch (err) {
    return serverError('settings:get', err, 'Failed to fetch settings');
  }
};

export const PUT: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user) return unauthorized();

  try {
    const body = await readJsonObject(request);
    if (!body) return json({ error: 'Invalid JSON body' }, 400);

    // Validate & sanitize optional Google Analytics / Tag Manager IDs
    let cleanGaId: string | undefined;
    if (typeof body.googleAnalyticsId === 'string') {
      const extracted = extractMeasurementId(body.googleAnalyticsId);
      if (extracted && !isValidGaId(extracted)) {
        return new Response(
          JSON.stringify({
            error:
              'Invalid Google Analytics Measurement ID. Expected format like G-XXXXXXXXXX (or leave empty to disable).',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      cleanGaId = extracted;
    }

    let cleanGtmId: string | undefined;
    if (typeof body.googleTagManagerId === 'string') {
      const extracted = extractGtmId(body.googleTagManagerId);
      if (extracted && !isValidGtmId(extracted)) {
        return new Response(
          JSON.stringify({
            error:
              'Invalid Google Tag Manager Container ID. Expected format like GTM-XXXXXXX (or leave empty to disable).',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      cleanGtmId = extracted;
    }

    // ---- Declarative, validated field table (limits match DB column sizes) ----
    const invalid: string[] = [];
    const out: Record<string, string | boolean | Date> = {};

    const textField = (key: string, max: number, opts: { required?: boolean } = {}) => {
      const v = body[key];
      if (v === undefined) return;
      if (typeof v !== 'string' || v.length > max) {
        invalid.push(`${key} (max ${max} characters)`);
        return;
      }
      const t = v.trim();
      if (opts.required && !t) return; // never blank out mandatory identity fields
      out[key] = t;
    };
    const urlField = (key: string, allowRelative: boolean, max = 1000) => {
      const v = body[key];
      if (v === undefined) return;
      if (typeof v !== 'string' || v.length > max) {
        invalid.push(`${key} (max ${max} characters)`);
        return;
      }
      const t = v.trim();
      if (t && !isSafeUrl(t, allowRelative)) {
        invalid.push(
          `${key} (must be a valid ${allowRelative ? 'http(s) or /relative' : 'http(s)'} URL)`
        );
        return;
      }
      out[key] = t;
    };
    const boolField = (key: string) => {
      if (typeof body[key] === 'boolean') out[key] = body[key] as boolean;
    };

    textField('siteTitle', 255, { required: true });
    textField('authorName', 255, { required: true });
    textField('authorBio', 2000);
    textField('copyrightText', 500);
    textField('postBottomCopy', 5000);
    textField('aboutText', 50_000);
    textField('legalEntityName', 255);
    textField('privacyPolicyText', 100_000);
    textField('termsOfServiceText', 100_000);
    textField('aiPolicyText', 100_000);
    textField('robotsTxt', 20_000);
    textField('description', 1000);
    textField('subscriptionSectionHeadline', 255);
    textField('subscriptionSectionSubtext', 2000);
    textField('subscriptionSectionCtaLabel', 100);
    textField('subscriptionPopupHeadline', 255);
    textField('subscriptionPopupSubtext', 2000);
    textField('subscriptionConfirmedHeadline', 255);
    textField('subscriptionConfirmedSubtext', 2000);
    // Homepage showcase / gateway callout
    textField('showcaseEyebrow', 100);
    textField('showcaseHeadline', 255);
    textField('showcaseSubtext', 1000);
    textField('showcaseCtaLabel', 100);

    for (const key of [
      'authorAvatar',
      'siteLogo',
      'favicon',
      'appleTouchIcon',
      'ogImage',
      'showcaseImage',
    ]) {
      urlField(key, true);
    }
    for (const key of ['domain', 'twitterUrl', 'linkedinUrl', 'githubUrl']) {
      urlField(key, false, 255);
    }

    if (body.contactEmail !== undefined) {
      const v = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : null;
      if (v === null || v.length > 255 || (v && !EMAIL_REGEX.test(v))) {
        invalid.push('contactEmail (must be a valid email address)');
      } else {
        out.contactEmail = v;
      }
    }

    boolField('subscriptionEnabled');
    boolField('subscriptionPopupEnabled');
    boolField('showcaseEnabled');
    // Showcase call-to-action may point to an absolute http(s) URL or a site-relative path
    urlField('showcaseCtaUrl', true, 500);

    // Analytics & search-engine verification (already extracted/validated above)
    if (cleanGaId !== undefined) out.googleAnalyticsId = cleanGaId;
    if (cleanGtmId !== undefined) out.googleTagManagerId = cleanGtmId;
    for (const key of [
      'googleSiteVerificationId',
      'bingSiteVerificationId',
      'pinterestVerificationId',
      'yandexVerificationId',
    ]) {
      if (typeof body[key] === 'string') {
        const token = extractVerificationToken(body[key] as string).slice(0, 255);
        // Tokens are rendered into <meta content="…">; allow only the safe token charset
        if (token && !/^[A-Za-z0-9_\-=.:+/]+$/.test(token)) {
          invalid.push(`${key} (contains unsupported characters)`);
        } else {
          out[key] = token;
        }
      }
    }

    if (invalid.length > 0) {
      return json({ error: `Invalid value for: ${invalid.join(', ')}.` }, 400);
    }

    const cleanPayload: Record<string, string | boolean | Date> = { ...out, updatedAt: new Date() };

    // Upsert into site_settings
    await db
      .insert(siteSettings)
      .values({
        id: 1,
        isSetupCompleted: true,
        ...cleanPayload,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          ...cleanPayload,
          updatedAt: new Date(),
        },
      });

    // Also sync the author's display name to the users table
    if (cleanPayload.authorName) {
      await db
        .update(users)
        .set({ name: cleanPayload.authorName as string, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }

    const resolved = await getSiteSettings();

    return new Response(JSON.stringify({ success: true, settings: resolved }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return serverError('settings:update', err, 'Failed to update settings');
  }
};
