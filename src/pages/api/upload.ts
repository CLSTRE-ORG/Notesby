// File: src/pages/api/upload.ts
// ============================================================
// Notesby — Sovereign Image & Asset Upload API Endpoint
// Handles authenticated multipart/form-data uploads with deep MIME
// validation, magic-byte inspection, size limits, collision-free naming,
// and sovereign storage across local, emulator, and Google Cloud Storage.
// ============================================================

import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import { uploadMedia } from '@/lib/storage';
import { isSetupCompleted } from '@/lib/auth';
import { serverError, rateLimit, tooManyRequests, clientIp } from '@/lib/http';

export const prerender = false;

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_SVG_BYTES = 1024 * 1024; // 1 MB

interface DetectedFormat {
  mimeType: string;
  ext: string;
}

const SVG_FORBIDDEN =
  /<\s*(script|foreignObject|iframe|embed|object|link|meta|audio|video|animate|set|use|image|style\b[^>]*@import)|<!ENTITY|<!DOCTYPE[^>]*\[|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|(?:xlink:)?href\s*=\s*["']\s*(?!#)[a-z][a-z0-9+.-]*:/i;

/**
 * Identifies an image strictly by its content (magic bytes). The client-supplied
 * filename and MIME type are never trusted, so a script or HTML payload cannot be
 * smuggled in as ".png". SVG (XML) is accepted only when free of active content.
 */
function detectImageFormat(buffer: Buffer): DetectedFormat | null {
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString('latin1');

  if (buffer.length >= 8) {
    if (
      buffer[0] === 0x89 &&
      ascii(1, 4) === 'PNG' &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { mimeType: 'image/png', ext: 'png' };
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { mimeType: 'image/jpeg', ext: 'jpg' };
    }
    if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') {
      return { mimeType: 'image/gif', ext: 'gif' };
    }
    if (buffer.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
      return { mimeType: 'image/webp', ext: 'webp' };
    }
    if (buffer.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) {
      return { mimeType: 'image/avif', ext: 'avif' };
    }
    if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
      return { mimeType: 'image/x-icon', ext: 'ico' };
    }
  }

  // SVG: root element must be <svg>, and the entire document is screened for active content
  // SVG is text: cap it far below the raster limit (legitimate logos/icons are a few KB)
  if (buffer.length > MAX_SVG_BYTES) return null;
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const prolog =
    /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE\s+svg[^>[]*>\s*)?<svg[\s>]/i;
  if (prolog.test(text) && !SVG_FORBIDDEN.test(text)) {
    return { mimeType: 'image/svg+xml', ext: 'svg' };
  }

  return null;
}

export const POST: APIRoute = async ({ request, locals, clientAddress }) => {
  // Signed-in admins get a generous allowance; the anonymous first-run wizard window is tight.
  const subject = locals.user ? `user:${locals.user.id}` : `ip:${clientIp(request, clientAddress)}`;
  const retry = await rateLimit(`upload:${subject}`, locals.user ? 120 : 20, 10 * 60 * 1000);
  if (retry) return tooManyRequests(retry);

  const setupDone = await isSetupCompleted();
  const user = locals.user;

  // Once setup is completed, uploads strictly require an authenticated admin session
  if (setupDone && !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const formData = await request.formData();
    const file = (formData.get('image') || formData.get('file')) as File | null;

    if (!file || !(file instanceof File) || file.size === 0) {
      return new Response(JSON.stringify({ error: 'No image file uploaded' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 1. Validate file size
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return new Response(
        JSON.stringify({
          error: 'Image exceeds the maximum allowed file size of 5MB.',
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // 2. Read array buffer & deeply inspect format
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const detected = detectImageFormat(buffer);
    if (!detected) {
      return new Response(
        JSON.stringify({
          error:
            'Unsupported file format. Please upload a valid PNG, JPEG, WebP, AVIF, GIF, SVG, or ICO image.',
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // 3. Generate clean, collision-free filename
    const timestamp = Date.now();
    const hash = crypto.randomBytes(6).toString('hex');
    const filename = `media-${timestamp}-${hash}.${detected.ext}`;

    // 4. Upload to sovereign storage
    const publicUrl = await uploadMedia(buffer, filename, detected.mimeType);

    return new Response(
      JSON.stringify({
        success: true,
        url: publicUrl,
        filename,
        mimeType: detected.mimeType,
      }),
      {
        status: 201,
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );
  } catch (err) {
    return serverError('upload', err, 'Failed to process image upload');
  }
};
