import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env, useCloudinary } from '../../config/env.js';
import { fail } from '../../utils/http-error.js';

if (useCloudinary) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/** Allowed types, recognised by the file's first bytes (the browser's MIME type is not trusted). */
const SIGNATURES: { ext: string; test: (bytes: Buffer) => boolean }[] = [
  { ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', test: (b) => b.subarray(0, 6).toString('ascii') === 'GIF87a' || b.subarray(0, 6).toString('ascii') === 'GIF89a' },
  { ext: 'webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
  { ext: 'pdf', test: (b) => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  {
    ext: 'svg',
    test: (b) => {
      const head = b.subarray(0, 512).toString('utf8').trimStart().toLowerCase();
      return head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'));
    },
  },
];

export function detectType(bytes: Buffer): string {
  return (
    SIGNATURES.find((signature) => signature.test(bytes))?.ext ??
    fail(415, 'Only images (PNG, JPG, WEBP, GIF, SVG) and PDF files can be uploaded.')
  );
}

function uploadToCloudinary(bytes: Buffer, ext: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: env.CLOUDINARY_FOLDER, resource_type: ext === 'pdf' ? 'raw' : 'image', format: ext === 'pdf' ? undefined : ext },
      (error, result) => (error || !result ? reject(error ?? new Error('Cloudinary upload failed')) : resolve(result.secure_url)),
    );
    stream.end(bytes);
  });
}

async function saveLocally(bytes: Buffer, ext: string): Promise<string> {
  const now = new Date();
  const folder = path.join(String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'));
  const name = `${randomBytes(12).toString('hex')}.${ext}`;
  await mkdir(path.resolve(env.UPLOAD_DIR, folder), { recursive: true });
  await writeFile(path.resolve(env.UPLOAD_DIR, folder, name), bytes);
  return `${env.PUBLIC_URL.replace(/\/$/, '')}/uploads/${folder.replace(/\\/g, '/')}/${name}`;
}

/** Stores an uploaded file on Cloudinary (or on local disk in development) and returns its URL. */
export async function store(bytes: Buffer): Promise<{ url: string }> {
  const ext = detectType(bytes);
  // Serverless hosts (Vercel) have no lasting disk: without Cloudinary, refuse clearly instead of
  // saving a file that disappears.
  if (!useCloudinary && process.env.VERCEL) {
    fail(503, 'Image uploads are not set up on the live server yet. Add the Cloudinary keys to enable them.');
  }
  const url = useCloudinary ? await uploadToCloudinary(bytes, ext) : await saveLocally(bytes, ext);
  return { url };
}
