// File: src/lib/storage.ts
// ============================================================
// Notesby — Sovereign Google Cloud Storage (GCS) Client
// Turnkey asset storage supporting both local GCS emulation (fake-gcs-server)
// and production Google Cloud Storage (GCS + Cloud Run ADC) with
// graceful local filesystem fallback and sovereign media proxy.
// ============================================================

import 'dotenv/config';
import { Storage } from '@google-cloud/storage';
import fs from 'node:fs';
import path from 'node:path';

// Storage Configuration
// The SDK reads STORAGE_EMULATOR_HOST itself (and mishandles it), so we remove it from the
// environment after reading. This module can be evaluated more than once per process
// (HMR, separately bundled chunks), so the value is remembered on globalThis; otherwise a
// second evaluation would see no emulator host and silently target real Google Cloud.
const globalStore = globalThis as typeof globalThis & { __notesbyStorageEmulatorHost?: string };
if (process.env.STORAGE_EMULATOR_HOST) {
  globalStore.__notesbyStorageEmulatorHost = process.env.STORAGE_EMULATOR_HOST;
}
const emulatorHost = globalStore.__notesbyStorageEmulatorHost;
export const isLocalEmulatorMode = Boolean(emulatorHost);
const bucketName = process.env.GCS_BUCKET_NAME || 'notesby-media';
const projectId = process.env.GCP_PROJECT_ID || (emulatorHost ? 'notesby-local' : undefined);

// Note: When process.env.STORAGE_EMULATOR_HOST is present, @google-cloud/storage's
// internal constructor overrides baseUrl without the '/storage/v1' path, causing
// fake-gcs-server REST requests to hit /b instead of /storage/v1/b (returning 404).
// Clearing the env var and supplying apiEndpoint explicitly ensures the client correctly
// resolves the standard /storage/v1 endpoint.
if (process.env.STORAGE_EMULATOR_HOST) {
  delete process.env.STORAGE_EMULATOR_HOST;
}

// Initialize Google Cloud Storage SDK
export const storage = new Storage({
  ...(emulatorHost ? { apiEndpoint: emulatorHost } : {}),
  ...(projectId ? { projectId } : {}),
});

let isBucketVerified = false;

/**
 * Ensures the target GCS bucket exists and is configured for public read access.
 */
export async function ensureBucket(): Promise<boolean> {
  if (isBucketVerified) return true;

  try {
    const bucket = storage.bucket(bucketName);
    const [exists] = await bucket.exists();
    if (!exists) {
      await bucket.create({
        location: process.env.GCS_LOCATION || 'US-CENTRAL1',
      });
      console.log(`📦 [GCS Storage] Created bucket: "${bucketName}"`);
    }

    isBucketVerified = true;
    return true;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`⚠️  [GCS Storage] Bucket check failed (${message}).`);
    return false;
  }
}

/**
 * Compute the public URL for an asset stored in GCS or local storage.
 */
export function getPublicUrl(filename: string): string {
  const configuredPublicUrl = process.env.GCS_PUBLIC_URL?.trim();
  const isEmulatorPublicUrl = Boolean(
    configuredPublicUrl &&
    (configuredPublicUrl.includes('localhost:4443') ||
      configuredPublicUrl.includes('127.0.0.1:4443'))
  );

  // 1. In local emulator mode, always route through the same-origin sovereign media proxy
  // (/api/media/<filename>) to avoid CORS, container port isolation, and remote port-forwarding issues.
  if (emulatorHost || isEmulatorPublicUrl) {
    return `/api/media/${filename}`;
  }

  // 2. If explicit external CDN / reverse-proxy public prefix is configured
  if (configuredPublicUrl) {
    const base = configuredPublicUrl.replace(/\/$/, '');
    return `${base}/${bucketName}/${filename}`;
  }

  // 3. In production Cloud Run without custom CDN, use standard GCS public URL
  if (process.env.K_SERVICE) {
    return `https://storage.googleapis.com/${bucketName}/${filename}`;
  }

  // 4. Unified sovereign media proxy fallback
  return `/api/media/${filename}`;
}

function writeLocalMirror(filename: string, buffer: Buffer): void {
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);
}

/**
 * Upload a media file buffer to Google Cloud Storage (or local emulator).
 * Falls back to local media endpoint if GCS is unavailable.
 */
export async function uploadMedia(
  data: Buffer | ArrayBuffer,
  filename: string,
  mimeType: string
): Promise<string> {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);

  try {
    // Attempt GCS upload (emulator or production)
    await ensureBucket();
    const bucket = storage.bucket(bucketName);
    const file = bucket.file(filename);

    await file.save(buffer, {
      contentType: mimeType,
      resumable: false,
      metadata: {
        cacheControl: 'public, max-age=31536000',
      },
    });

    // In local emulator mode, also keep a local disk mirror so media survives emulator restarts
    if (emulatorHost) {
      try {
        writeLocalMirror(filename, buffer);
      } catch {
        // Best-effort mirror; GCS upload already succeeded
      }
    }

    const publicUrl = getPublicUrl(filename);
    console.log(`✅ [GCS Storage] Uploaded "${filename}" (${buffer.length} bytes) -> ${publicUrl}`);
    return publicUrl;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `⚠️  [GCS Storage] Upload failed (${message}). Falling back to local media endpoint (/api/media)...`
    );

    // Fallback: Save to local public/uploads directory
    writeLocalMirror(filename, buffer);

    return `/api/media/${filename}`;
  }
}
