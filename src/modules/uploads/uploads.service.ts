import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { get as getBlob, put as putBlob } from '@vercel/blob';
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

/**
 * Where files go. Two kinds of upload:
 * - public images (products, banners, categories, brands, logo, avatars): shown on the website, so they
 *   get a public CDN URL;
 * - private documents (CNIC, income proof, guarantor papers): never public. They are stored under a
 *   "private:" reference and only streamed through GET /admin/documents/:id/file after a permission check.
 *
 * Providers, the first one configured wins:
 *   images:     Vercel Blob public store (BLOB_READ_WRITE_TOKEN) > Cloudinary > local disk (development)
 *   documents:  Vercel Blob private store (DOCUMENTS_READ_WRITE_TOKEN) > Cloudinary "authenticated"
 *               > local disk outside the public /uploads folder (development)
 */
export type UploadPurpose = 'image' | 'document';

/** Allowed types, recognised by the file's first bytes (the browser's MIME type is not trusted). */
const SIGNATURES: { ext: string; type: string; test: (bytes: Buffer) => boolean }[] = [
  {
    ext: 'png',
    type: 'image/png',
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { ext: 'jpg', type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    ext: 'gif',
    type: 'image/gif',
    test: (b) => b.subarray(0, 6).toString('ascii') === 'GIF87a' || b.subarray(0, 6).toString('ascii') === 'GIF89a',
  },
  {
    ext: 'webp',
    type: 'image/webp',
    test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  { ext: 'pdf', type: 'application/pdf', test: (b) => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  // No SVG: an SVG file can carry script, and none of the admin uploads (photos, logos, CNIC scans) needs it.
];

const CONTENT_TYPES: Record<string, string> = Object.fromEntries(SIGNATURES.map((s) => [s.ext, s.type]));
const contentTypeOf = (ext: string) => CONTENT_TYPES[ext] ?? 'application/octet-stream';

export function detectType(bytes: Buffer): string {
  return (
    SIGNATURES.find((signature) => signature.test(bytes))?.ext ??
    fail(415, 'Only images (PNG, JPG, WEBP, GIF) and PDF files can be uploaded.')
  );
}

/** "images/2026/12/<24 hex>.<ext>" or "documents/…": a name nobody can guess and that is never reused. */
function newKey(folder: 'images' | 'documents', ext: string): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${folder}/${now.getFullYear()}/${month}/${randomBytes(12).toString('hex')}.${ext}`;
}

function uploadToCloudinary(bytes: Buffer, ext: string, type: 'upload' | 'authenticated'): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: type === 'authenticated' ? `${env.CLOUDINARY_FOLDER}/documents` : env.CLOUDINARY_FOLDER,
        resource_type: ext === 'pdf' ? 'raw' : 'image',
        format: ext === 'pdf' ? undefined : ext,
        type,
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error('Cloudinary upload failed'));
        } else if (type === 'authenticated') {
          resolve(`private:cloudinary:${result.resource_type}:${result.public_id}:${ext}`);
        } else {
          resolve(result.secure_url);
        }
      },
    );
    stream.end(bytes);
  });
}

// ------------------------------------------------------------------ public images

async function storeImage(bytes: Buffer, ext: string): Promise<string> {
  const key = newKey('images', ext);
  if (env.BLOB_READ_WRITE_TOKEN) {
    const blob = await putBlob(key, bytes, {
      access: 'public',
      token: env.BLOB_READ_WRITE_TOKEN,
      contentType: contentTypeOf(ext),
      // The name is random and never reused, so the CDN and browsers may keep it for a year.
      cacheControlMaxAge: 365 * 24 * 60 * 60,
    });
    return blob.url;
  }
  if (useCloudinary) return uploadToCloudinary(bytes, ext, 'upload');
  const file = path.resolve(env.UPLOAD_DIR, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return `${env.PUBLIC_URL.replace(/\/$/, '')}/uploads/${key}`;
}

// ------------------------------------------------------------------ private documents

/** Local folder for private documents: beside UPLOAD_DIR, not inside it, so /uploads never serves them. */
const privateDir = () => path.resolve(env.UPLOAD_DIR, '..', 'private-uploads');

async function storeDocument(bytes: Buffer, ext: string): Promise<string> {
  const key = newKey('documents', ext);
  if (env.DOCUMENTS_READ_WRITE_TOKEN) {
    await putBlob(key, bytes, { access: 'private', token: env.DOCUMENTS_READ_WRITE_TOKEN, contentType: contentTypeOf(ext) });
    return `private:blob:${key}`;
  }
  if (useCloudinary) return uploadToCloudinary(bytes, ext, 'authenticated');
  const file = path.resolve(privateDir(), key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return `private:local:${key}`;
}

/** Exactly the references storeDocument() makes: anything else is refused, so a crafted one cannot reach other files. */
const PRIVATE_REF =
  /^private:(?:(blob|local):(documents\/\d{4}\/\d{2}\/[a-f0-9]{24}\.(png|jpg|gif|webp|pdf))|cloudinary:(image|raw):([\w/-]{1,200}):(png|jpg|gif|webp|pdf))$/;

export function isPrivateRef(url: string): boolean {
  return url.startsWith('private:');
}

export function isValidPrivateRef(url: string): boolean {
  return PRIVATE_REF.test(url);
}

const fromWeb = (stream: ReadableStream<Uint8Array>) => Readable.fromWeb(stream as unknown as WebReadableStream<Uint8Array>);

/** Opens a private document. Null when the reference is unknown or the file is gone. */
export async function openDocument(ref: string): Promise<{ stream: Readable; contentType: string } | null> {
  const match = PRIVATE_REF.exec(ref);
  if (!match) return null;
  const [, provider, key, keyExt, resourceType, publicId, cloudExt] = match;
  if (provider === 'blob') {
    if (!env.DOCUMENTS_READ_WRITE_TOKEN) return null;
    const result = await getBlob(key!, { access: 'private', token: env.DOCUMENTS_READ_WRITE_TOKEN, useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return { stream: fromWeb(result.stream), contentType: contentTypeOf(keyExt!) };
  }
  if (provider === 'local') {
    try {
      const bytes = await readFile(path.resolve(privateDir(), key!));
      return { stream: Readable.from(bytes), contentType: contentTypeOf(keyExt!) };
    } catch {
      return null;
    }
  }
  if (!useCloudinary) return null;
  // Cloudinary "authenticated": a 5-minute signed link, fetched here and never handed to the browser.
  const url = cloudinary.utils.private_download_url(publicId!, resourceType === 'raw' ? '' : cloudExt!, {
    resource_type: resourceType,
    type: 'authenticated',
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });
  const response = await fetch(url);
  if (!response.ok || !response.body) return null;
  return { stream: fromWeb(response.body), contentType: contentTypeOf(cloudExt!) };
}

// ------------------------------------------------------------------ entry point

/** True when a file of this kind can be kept: Vercel has no lasting disk, so it needs a storage service. */
export function canStore(purpose: UploadPurpose): boolean {
  if (!process.env.VERCEL) return true;
  return purpose === 'image'
    ? Boolean(env.BLOB_READ_WRITE_TOKEN || useCloudinary)
    : Boolean(env.DOCUMENTS_READ_WRITE_TOKEN || useCloudinary);
}

/** Stores an uploaded file and returns its public URL (images) or private reference (documents). */
export async function store(bytes: Buffer, purpose: UploadPurpose = 'image'): Promise<{ url: string }> {
  const ext = detectType(bytes);
  if (purpose === 'image' && ext === 'pdf') fail(415, 'Only images (PNG, JPG, WEBP, GIF) can be used here.');
  if (!canStore(purpose)) {
    fail(
      503,
      purpose === 'image'
        ? 'Image uploads are not set up on the live server yet: connect a public Vercel Blob store.'
        : 'Document uploads are not set up on the live server yet: connect a private Vercel Blob store.',
    );
  }
  return { url: purpose === 'image' ? await storeImage(bytes, ext) : await storeDocument(bytes, ext) };
}
