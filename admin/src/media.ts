import { api } from './api';
import type { Media } from './types';

/** The shapes the app shows pictures in. Photos are cropped to these before upload. */
export const PHOTO_SHAPES = {
  /** product photos: 4:3, like a phone camera; the app's home cards use the same shape */
  product: { aspect: 4 / 3, width: 1280, label: 'Product photo' },
  /** category pictures: square, shown as a circle on the home screen */
  category: { aspect: 1, width: 800, label: 'Category picture' },
  /** home screen banners: wide strip */
  banner: { aspect: 2.1, width: 1260, label: 'Banner picture' },
} as const;
export type PhotoShape = keyof typeof PHOTO_SHAPES;

export const MAX_FILE_MB = 30;
/** The server (nginx) takes at most 2 MB per upload. */
const MAX_UPLOAD_BYTES = 1.9 * 1024 * 1024;
/** The working copy in the editor; enough detail for a 2× zoom of the biggest output. */
const WORKING_MAX_SIDE = 2600;

export class PhotoError extends Error {}

/**
 * Opens a picked file as a picture the editor can draw. The browser turns it the right way up (phone photos are
 * often stored sideways with a note to rotate them), and big photos are scaled down to a working copy.
 */
export async function openPhoto(file: File): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new PhotoError('This file is not a photo. Choose a JPG, PNG or WebP picture.');
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new PhotoError(`This photo is bigger than ${MAX_FILE_MB} MB. Choose a smaller one.`);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new PhotoError(
        /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
          ? 'This browser cannot open iPhone HEIC photos. On the iPhone choose Settings › Camera › Formats › Most Compatible, or send the photo as JPG.'
          : 'This photo could not be opened. Try saving it as a JPG or PNG first.',
      );
    }
    const scale = Math.min(1, WORKING_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, scale };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A copy turned a quarter to the right. */
export function rotateRight(source: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

/** Where the picture sits in the frame: scale (frame px per picture px) and the picture's top-left corner. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

/** Draws the frame's content into a box of any size, filled the way the app does it (cover, centred). */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  view: View,
  frame: { width: number; height: number },
  box: { width: number; height: number },
) {
  const f = Math.max(box.width / frame.width, box.height / frame.height);
  const dx = (box.width - frame.width * f) / 2;
  const dy = (box.height - frame.height * f) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, box.width, box.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, dx + view.x * f, dy + view.y * f, source.width * view.scale * f, source.height * view.scale * f);
}

function toBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoError('The photo could not be prepared. Please try again.'))), 'image/jpeg', quality),
  );
}

/**
 * The finished photo: exactly the frame, at the size the app needs, saved as JPG. Re-saving also drops the
 * camera's hidden details, such as where the photo was taken.
 */
export async function renderPhoto(source: HTMLCanvasElement, view: View, frame: { width: number; height: number }, shape: PhotoShape) {
  const { aspect, width } = PHOTO_SHAPES[shape];
  const out = document.createElement('canvas');
  out.width = width;
  out.height = Math.round(width / aspect);
  drawFrame(out.getContext('2d')!, source, view, frame, out);
  for (const quality of [0.86, 0.78, 0.68, 0.58]) {
    const blob = await toBlob(out, quality);
    if (blob.size <= MAX_UPLOAD_BYTES) return blob;
  }
  throw new PhotoError('This photo is too detailed to upload. Try another photo.');
}

/** Sends a finished photo to the server; the answer has the path to save on the product. */
export async function uploadPhoto(blob: Blob) {
  const res = await api<{ media: Media }>('/admin/media', { raw: blob });
  return res.media;
}

/**
 * How much real detail the frame holds compared with the size the app uses (1 = enough; below ~0.6 it may look soft).
 * workingScale: how much the editor's copy was scaled down from the original photo.
 */
export function sharpness(view: View, frame: { width: number }, shape: PhotoShape, workingScale: number) {
  const originalPixelsAcross = frame.width / view.scale / workingScale;
  return originalPixelsAcross / PHOTO_SHAPES[shape].width;
}
