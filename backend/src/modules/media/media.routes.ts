import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors';
import { MEDIA_PATH, readMedia } from './media.service';

const FILE = /^([a-z0-9]{20,40})\.(jpg|png|webp)$/;

/** Uploaded photos, public at /media/<id>.<ext>. A photo never changes once uploaded, so it can be cached for good. */
export const mediaRouter = Router();

mediaRouter.get('/:file', async (req, res) => {
  const match = FILE.exec(String(req.params.file));
  const media = match ? await readMedia(match[1]) : null;
  if (!match || !media || media.ext !== match[2]) throw notFound('Photo');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('ETag', `"${media.sha256.slice(0, 32)}"`);
  // the app and other sites may show the picture (helmet's default allows only this site)
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (req.fresh) {
    res.status(304).end();
    return;
  }
  res.type(media.mime);
  res.setHeader('Content-Length', String(media.bytes.length));
  res.end(media.bytes);
});

/** The address the request came in on; nginx passes the public host and scheme (http now, https with a domain). */
export const requestOrigin = (req: Request) => `${req.protocol}://${req.get('host') ?? 'localhost'}`;

export const absoluteMediaUrl = (req: Request, path: string) => (MEDIA_PATH.test(path) ? `${requestOrigin(req)}${path}` : path);

/** A product/category/banner picture sent by the admin panel: one of our uploads, or a web address. */
export const imageRefSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => MEDIA_PATH.test(v) || /^https?:\/\/[^\s/]+/i.test(v), 'Upload a photo, or give a full web address');

function expand(value: unknown, origin: string, depth: number): unknown {
  if (value === null || typeof value !== 'object' || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => expand(v, origin, depth + 1));
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value; // Date, Buffer, …
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (key === 'imageUrl' && typeof v === 'string') out[key] = MEDIA_PATH.test(v) ? origin + v : v;
    else if (key === 'imageUrls' && Array.isArray(v)) out[key] = v.map((x) => (typeof x === 'string' && MEDIA_PATH.test(x) ? origin + x : x));
    else out[key] = expand(v, origin, depth + 1);
  }
  return out;
}

/**
 * Photos are stored as "/media/<id>.<ext>". Every API answer gives them as full addresses on the host the caller
 * used (imageUrl / imageUrls fields), so the same photos keep working after a move from the IP address to a domain.
 */
export function expandMediaUrls(): RequestHandler {
  return (req, res, next) => {
    const send = res.json.bind(res);
    res.json = (body?: unknown) => send(expand(body, requestOrigin(req), 0));
    next();
  };
}
