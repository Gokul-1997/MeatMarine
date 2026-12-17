import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError, badRequest } from '../../lib/errors';

/** nginx in front of the API refuses bodies over 2 MB (client_max_body_size in deploy/ec2-setup.sh). */
export const MEDIA_MAX_BYTES = 2 * 1024 * 1024;
export const MEDIA_MIN_SIDE = 200;
export const MEDIA_MAX_SIDE = 8000;
export const MEDIA_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** "/media/<id>.<ext>" – what products, categories and banners store for an uploaded photo. */
export const MEDIA_PATH = /^\/media\/([a-z0-9]{20,40})\.(jpg|png|webp)$/;
export const mediaPath = (m: { id: string; ext: string }) => `/media/${m.id}.${m.ext}`;

export interface ImageInfo {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
  width: number;
  height: number;
}

/** What kind of picture the bytes are, read from the file itself (never from the name or the declared type). */
export function sniffImage(buf: Buffer): ImageInfo | null {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { mime: 'image/png', ext: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    const size = jpegSize(buf);
    return size ? { mime: 'image/jpeg', ext: 'jpg', ...size } : null;
  }
  if (buf.length >= 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const size = webpSize(buf);
    return size ? { mime: 'image/webp', ext: 'webp', ...size } : null;
  }
  return null;
}

/** Width and height from the first frame header (SOF) of a JPEG. */
function jpegSize(buf: Buffer) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2; // markers without a length
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // image data before any frame header
    const length = buf.readUInt16BE(i + 2);
    if (length < 2) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + length;
  }
  return null;
}

function webpSize(buf: Buffer) {
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (buf[20] !== 0x2f) return null;
    const [b1, b2, b3, b4] = [buf[21], buf[22], buf[23], buf[24]];
    return { width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
  }
  if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  return null;
}

const publicFields = { id: true, ext: true, mime: true, size: true, width: true, height: true } satisfies Prisma.MediaFileSelect;

/**
 * Checks and stores an uploaded photo. The same photo uploaded twice is stored once.
 * The admin panel crops and re-saves every photo in the browser first, which also removes the camera's
 * hidden details (such as the place the photo was taken).
 */
export async function saveMedia(buf: Buffer, createdById?: string) {
  if (buf.length === 0) throw badRequest('The photo is empty. Please choose it again.', undefined, 'EMPTY_FILE');
  const info = sniffImage(buf);
  if (!info) throw new AppError(415, 'UNSUPPORTED_IMAGE', 'This file is not a JPG, PNG or WebP photo.');
  if (Math.min(info.width, info.height) < MEDIA_MIN_SIDE) {
    throw badRequest(
      `This photo is too small (${info.width} × ${info.height} pixels). Use one at least ${MEDIA_MIN_SIDE} pixels on each side.`,
      undefined,
      'IMAGE_TOO_SMALL',
    );
  }
  if (Math.max(info.width, info.height) > MEDIA_MAX_SIDE) {
    throw badRequest(`This photo is too big (${info.width} × ${info.height} pixels).`, undefined, 'IMAGE_TOO_BIG');
  }
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const existing = await prisma.mediaFile.findUnique({ where: { sha256 }, select: publicFields });
  if (existing) return existing;
  try {
    return await prisma.mediaFile.create({
      data: { mime: info.mime, ext: info.ext, bytes: new Uint8Array(buf), size: buf.length, width: info.width, height: info.height, sha256, createdById },
      select: publicFields,
    });
  } catch (err) {
    // the same photo sent twice at the same moment
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return prisma.mediaFile.findUniqueOrThrow({ where: { sha256 }, select: publicFields });
    }
    throw err;
  }
}

interface CachedMedia {
  mime: string;
  ext: string;
  sha256: string;
  bytes: Buffer;
}

/** Recently served photos stay in memory, so the app's product lists do not hit the database for every picture. */
const CACHE_LIMIT_BYTES = 48 * 1024 * 1024;
const cache = new Map<string, CachedMedia>();
let cachedBytes = 0;

export async function readMedia(id: string): Promise<CachedMedia | null> {
  const hit = cache.get(id);
  if (hit) {
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  const row = await prisma.mediaFile.findUnique({ where: { id }, select: { mime: true, ext: true, sha256: true, bytes: true } });
  if (!row) return null;
  const entry = { mime: row.mime, ext: row.ext, sha256: row.sha256, bytes: Buffer.from(row.bytes) };
  cache.set(id, entry);
  cachedBytes += entry.bytes.length;
  for (const [key, value] of cache) {
    if (cachedBytes <= CACHE_LIMIT_BYTES) break;
    cache.delete(key);
    cachedBytes -= value.bytes.length;
  }
  return entry;
}

/**
 * Turns the photos sent by the admin panel into what is stored: one of our uploads becomes "/media/<id>.<ext>"
 * (also when it comes back as a full address), any other web address is kept as it is. Duplicates are dropped.
 */
export async function normalizeImageRefs(refs: string[]): Promise<string[]> {
  const parsed = refs.map((ref) => {
    let path: string | null = ref.startsWith('/') ? ref : null;
    if (!path) {
      try {
        const url = new URL(ref);
        if (MEDIA_PATH.test(url.pathname)) path = url.pathname;
      } catch {
        /* checked by the schema already */
      }
    }
    return { ref, id: path ? (MEDIA_PATH.exec(path)?.[1] ?? null) : null, relative: ref.startsWith('/') };
  });
  const ids = [...new Set(parsed.flatMap((p) => (p.id ? [p.id] : [])))];
  const known = new Map(
    ids.length ? (await prisma.mediaFile.findMany({ where: { id: { in: ids } }, select: { id: true, ext: true } })).map((m) => [m.id, m.ext]) : [],
  );
  const out = parsed.map((p) => {
    const ext = p.id ? known.get(p.id) : undefined;
    if (p.id && ext) return mediaPath({ id: p.id, ext });
    if (p.relative) throw badRequest('A photo could not be found. Please upload it again.', undefined, 'PHOTO_NOT_FOUND');
    return p.ref;
  });
  return [...new Set(out)];
}

export async function normalizeImageRef(ref: string | null | undefined) {
  if (ref === undefined || ref === null || ref === '') return ref === '' ? null : ref;
  return (await normalizeImageRefs([ref]))[0];
}
