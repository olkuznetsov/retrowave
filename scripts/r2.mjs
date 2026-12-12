// Shared R2 helpers for the catalog scripts. Credentials: R2_ACCOUNT_ID / R2_ACCESS_KEY / R2_SECRET_KEY
// in the gitignored .env; run from the repo root (npm scripts do).
import {
  S3Client, GetObjectCommand, PutObjectCommand, CopyObjectCommand,
  CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3';
import { open, stat } from 'node:fs/promises';

try { process.loadEnvFile(); } catch { /* CI or env already set */ }

export const BUCKET = 'retrowave-roms';
export const PUBLIC_URL = process.env.VITE_R2_PUBLIC_URL || 'https://pub-44598954bf774754af38263b7890873b.r2.dev';
// CATALOG_KEY=catalog-test.json npm run … works on a scratch copy (the site only reads catalog.json)
export const CATALOG_KEY = process.env.CATALOG_KEY || 'catalog.json';

let client;
function s3() {
  if (client) return client;
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY, R2_SECRET_KEY } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY || !R2_SECRET_KEY) {
    throw new Error('R2_ACCOUNT_ID, R2_ACCESS_KEY and R2_SECRET_KEY must be set in .env');
  }
  client = new S3Client({
    region: 'auto',
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY, secretAccessKey: R2_SECRET_KEY },
  });
  return client;
}

export const CONTENT_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json',
};

/** Covers: browsers keep them a week (r2.dev sends no caching header of its own) */
export const COVER_CACHE = 'public, max-age=604800';

export async function putBytes(key, body, contentType = 'application/octet-stream', cacheControl) {
  await s3().send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }));
}

const PART_SIZE = 50 * 1024 * 1024;
const PARALLEL = 4;

/** Upload a local file; big ones go multipart (50 MB parts, 4 at a time) with a progress line. */
export async function putFile(localPath, key, contentType = 'application/octet-stream', cacheControl) {
  const { size } = await stat(localPath);
  const fh = await open(localPath, 'r');
  const read = async (offset, length) => {
    const buf = Buffer.alloc(length);
    await fh.read(buf, 0, length, offset);
    return buf;
  };
  try {
    if (size <= PART_SIZE) return await putBytes(key, await read(0, size), contentType, cacheControl);

    const { UploadId } = await s3().send(new CreateMultipartUploadCommand({ Bucket: BUCKET, Key: key, ContentType: contentType }));
    const count = Math.ceil(size / PART_SIZE);
    const parts = new Array(count);
    let next = 0;
    let done = 0;
    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, count) }, async () => {
        while (next < count) {
          const i = next++;
          const offset = i * PART_SIZE;
          const body = await read(offset, Math.min(PART_SIZE, size - offset));
          const { ETag } = await s3().send(new UploadPartCommand({ Bucket: BUCKET, Key: key, UploadId, PartNumber: i + 1, Body: body }));
          parts[i] = { ETag, PartNumber: i + 1 };
          done++;
          process.stdout.write(`\r  ${key}: ${Math.round((done / count) * 100)}% (${done}/${count} parts)`);
        }
      }));
      process.stdout.write('\n');
      await s3().send(new CompleteMultipartUploadCommand({ Bucket: BUCKET, Key: key, UploadId, MultipartUpload: { Parts: parts } }));
    } catch (err) {
      await s3().send(new AbortMultipartUploadCommand({ Bucket: BUCKET, Key: key, UploadId })).catch(() => {});
      throw err;
    }
  } finally {
    await fh.close();
  }
}

/** The catalog as stored (authoritative — read through the S3 API, not the cached public URL). */
export async function getCatalog() {
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: BUCKET, Key: CATALOG_KEY }));
    return JSON.parse(await res.Body.transformToString());
  } catch (err) {
    if (err.name === 'NoSuchKey') return null;
    throw err;
  }
}

/** Write the catalog; the previous one is kept as catalog-history/<time>.json. */
export async function putCatalog(catalog) {
  const backup = `catalog-history/${CATALOG_KEY.replace(/\.json$/, '')}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  try {
    await s3().send(new CopyObjectCommand({ Bucket: BUCKET, Key: backup, CopySource: `${BUCKET}/${CATALOG_KEY}` }));
  } catch (err) {
    if (err.name !== 'NoSuchKey') throw err;
  }
  const body = `${JSON.stringify({ ...catalog, updatedAt: new Date().toISOString() }, null, 2)}\n`;
  // no-cache: browsers revalidate (cheap 304 via ETag), so a new game shows up on the next visit
  await putBytes(CATALOG_KEY, body, 'application/json', 'no-cache');
  return backup;
}
