import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.ts';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

export async function ensureUploadsDir(): Promise<void> {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export function getSafeExtension(mimeType: string, originalName: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
  };
  if (map[mimeType]) return map[mimeType];
  const ext = path.extname(originalName).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return ext;
  return '.png';
}

export async function saveUploadedImage(
  buffer: Buffer,
  mimeType: string,
  originalName: string
): Promise<{ filename: string; url: string; relativeUrl: string; size: number }> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error('Unsupported image format. Only JPG, JPEG, PNG, and WebP are allowed.');
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image size must be between 1 byte and 10 MB.');
  }

  await ensureUploadsDir();
  const ext = getSafeExtension(mimeType, originalName);
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const filePath = path.join(UPLOADS_DIR, filename);

  await fs.writeFile(filePath, buffer);

  const relativeUrl = `/uploads/${filename}`;
  const publicBase = env.PUBLIC_BASE_URL.replace(/\/$/, '');
  const url = `${publicBase}${relativeUrl}`;

  return {
    filename,
    url,
    relativeUrl,
    size: buffer.byteLength,
  };
}

export async function deleteUploadedImage(filename: string): Promise<boolean> {
  const sanitized = path.basename(filename);
  if (!sanitized || sanitized !== filename || sanitized.includes('..')) {
    throw new Error('Invalid filename');
  }
  const filePath = path.join(UPLOADS_DIR, sanitized);
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}
