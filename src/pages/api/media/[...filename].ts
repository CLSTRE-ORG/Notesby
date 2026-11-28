// File: src/pages/api/media/[...filename].ts
// ============================================================
// Notesby — Sovereign Media Asset Proxy & CDN Endpoint
// Streams media assets from Google Cloud Storage (or local fallback)
// directly through the application port, bypassing cross-origin,
// private bucket 403s, and container port isolation.
// ============================================================

import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { storage, isLocalEmulatorMode } from '@/lib/storage';

export const prerender = false;

const bucketName = process.env.GCS_BUCKET_NAME || 'notesby-media';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function readGcsFile(filename: string): Promise<{ buffer: Buffer; contentType?: string } | null> {
  return new Promise((resolve, reject) => {
    const bucket = storage.bucket(bucketName);
    const file = bucket.file(filename);
    const stream = file.createReadStream({ validation: false });
    // Prevent Node EventEmitter MaxListenersExceededWarning from @google-cloud/storage internal PassThrough
    stream.setMaxListeners(0);

    let contentType: string | undefined;
    const chunks: Buffer[] = [];

    stream.on('response', (res: { headers?: Record<string, string | string[] | undefined> }) => {
      const header = res?.headers?.['content-type'];
      if (typeof header === 'string') {
        contentType = header;
      }
    });

    stream.on('data', (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    stream.on('error', (err: Error & { code?: number }) => {
      if (err?.code === 404) {
        resolve(null);
        return;
      }
      reject(err);
    });

    stream.on('end', () => {
      resolve({ buffer: Buffer.concat(chunks), contentType });
    });
  });
}

// Only MIME types we mint ourselves are ever served; anything else is forced to a
// download-safe type so a stray object in the bucket can never execute as HTML/JS.
const SERVABLE_TYPES = new Set(Object.values(MIME_MAP));

function serveBuffer(buffer: Buffer, contentType: string): Response {
  const baseType = contentType.split(';')[0].trim().toLowerCase();
  const safeType = SERVABLE_TYPES.has(baseType) ? baseType : 'application/octet-stream';
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': safeType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      // Neutralises any script inside an SVG opened directly on this origin
      'Content-Security-Policy':
        "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Disposition': 'inline',
    },
  });
}

export const GET: APIRoute = async ({ params }) => {
  const rawFilename = params.filename;

  if (!rawFilename) {
    return new Response('Not Found', { status: 404 });
  }

  // Security: Prevent directory traversal and restrict to our own generated filename charset
  const filename = path.basename(rawFilename);
  if (
    filename !== rawFilename ||
    filename.includes('..') ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/.test(filename)
  ) {
    return new Response('Invalid media filename', { status: 400 });
  }

  const ext = path.extname(filename).toLowerCase();
  const defaultMime = MIME_MAP[ext] || 'application/octet-stream';
  const localFilePath = path.join(process.cwd(), 'public', 'uploads', filename);

  // 1. In local emulator mode, prefer the local disk mirror for instant zero-stream responses
  if (isLocalEmulatorMode && fs.existsSync(localFilePath)) {
    try {
      const buffer = await fs.promises.readFile(localFilePath);
      return serveBuffer(buffer, defaultMime);
    } catch {
      // Fall through to GCS emulator
    }
  }

  // 2. Stream from Google Cloud Storage (single round-trip, no PassThrough listener leak)
  try {
    const result = await readGcsFile(filename);
    if (result) {
      return serveBuffer(result.buffer, result.contentType || defaultMime);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Media Proxy] GCS read attempt for "${filename}" failed: ${message}`);
  }

  // 3. Fallback to local filesystem (public/uploads/)
  if (fs.existsSync(localFilePath)) {
    try {
      const buffer = await fs.promises.readFile(localFilePath);
      return serveBuffer(buffer, defaultMime);
    } catch {
      return new Response('Failed to read local media file', { status: 500 });
    }
  }

  // 4. Graceful fallback for missing avatars; return 404 for missing note media so editor error UI activates
  if (filename.toLowerCase().includes('avatar')) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: '/images/notesby-mark.png',
        'Cache-Control': 'no-cache',
      },
    });
  }

  return new Response('Media asset not found', {
    status: 404,
    headers: { 'Cache-Control': 'no-cache' },
  });
};
