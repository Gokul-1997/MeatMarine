import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Expand, ImageOff, Maximize, RotateCw, TriangleAlert, ZoomIn, ZoomOut } from 'lucide-react';
import { errorText } from '../api';
import { drawFrame, openPhoto, PHOTO_SHAPES, renderPhoto, rotateRight, sharpness, uploadPhoto, type PhotoShape, type View } from '../media';
import type { Media } from '../types';
import { Button, Callout, EmptyState, IconButton, Modal, Spinner } from './ui';

interface Preview {
  label: string;
  width: number;
  height: number;
  round?: boolean;
}

/** Places in the app that show the picture, each filling its own shape (the edges of the frame may be cut). */
const PREVIEWS: Record<PhotoShape, Preview[]> = {
  product: [
    { label: 'Product page', width: 132, height: 114 },
    { label: 'Home screen', width: 132, height: 98 },
    { label: 'Lists', width: 132, height: 73 },
    { label: 'Cart', width: 54, height: 54 },
  ],
  category: [
    { label: 'Home screen', width: 78, height: 78, round: true },
    { label: 'Categories tab', width: 150, height: 112 },
  ],
  banner: [],
};

const MAX_ZOOM = 4;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

interface Frame {
  width: number;
  height: number;
}

function viewFor(src: Frame, frame: Frame, zoom: number, center: { x: number; y: number }): View {
  const cover = Math.max(frame.width / src.width, frame.height / src.height);
  const scale = cover * zoom;
  const w = src.width * scale;
  const h = src.height * scale;
  const x = w >= frame.width ? clamp(frame.width / 2 - center.x * scale, frame.width - w, 0) : (frame.width - w) / 2;
  const y = h >= frame.height ? clamp(frame.height / 2 - center.y * scale, frame.height - h, 0) : (frame.height - h) / 2;
  return { scale, x, y };
}

function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/**
 * Crop a picked photo to the shape the app shows, see it the way customers will, then upload it.
 * Drag to move, scroll / pinch / the slider to zoom, rotate a sideways photo.
 */
export function ImageCropper({
  file,
  shape,
  title,
  note,
  onCancel,
  onDone,
}: {
  file: File;
  shape: PhotoShape;
  title?: string;
  /** e.g. "Photo 2 of 3" */
  note?: string;
  onCancel: () => void;
  onDone: (media: Media) => void;
}) {
  const { aspect } = PHOTO_SHAPES[shape];
  const [source, setSource] = useState<{ canvas: HTMLCanvasElement; scale: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0, y: 0 });
  const [frame, setFrame] = useState<Frame>({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLCanvasElement>(null);
  const previewRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; cx: number; cy: number; dist: number; zoom: number } | null>(null);

  // open the file
  useEffect(() => {
    let live = true;
    openPhoto(file).then(
      (s) => {
        if (!live) return;
        setSource(s);
        setCenter({ x: s.canvas.width / 2, y: s.canvas.height / 2 });
        setZoom(1);
      },
      (err) => live && setLoadError(errorText(err)),
    );
    return () => {
      live = false;
    };
  }, [file]);

  // the frame is as wide as the space allows, in the app's shape
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const maxW = el.clientWidth;
      const maxH = Math.min(window.innerHeight * 0.46, 420);
      const width = Math.floor(Math.min(maxW, maxH * aspect));
      setFrame({ width, height: Math.round(width / aspect) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect, source]);

  const src = source?.canvas;
  const minZoom = src && frame.width ? Math.min(frame.width / src.width, frame.height / src.height) / Math.max(frame.width / src.width, frame.height / src.height) : 1;
  const view = useMemo(() => (src && frame.width ? viewFor(src, frame, zoom, center) : null), [src, frame, zoom, center]);

  // draw the frame and the previews
  useEffect(() => {
    if (!src || !view || !stageRef.current) return;
    drawFrame(sizeCanvas(stageRef.current, frame.width, frame.height), src, view, frame, frame);
    PREVIEWS[shape].forEach((p, i) => {
      const c = previewRefs.current[i];
      if (c) drawFrame(sizeCanvas(c, p.width, p.height), src, view, frame, p);
    });
  }, [src, view, frame, shape]);

  /** Moves the picture by a distance on screen, keeping the frame filled where possible. */
  const moveBy = useCallback(
    (dx: number, dy: number, from = center, atZoom = zoom) => {
      if (!src || !frame.width) return;
      const v = viewFor(src, frame, atZoom, from);
      const next = viewFor(src, frame, atZoom, { x: from.x - dx / v.scale, y: from.y - dy / v.scale });
      setCenter({ x: (frame.width / 2 - next.x) / next.scale, y: (frame.height / 2 - next.y) / next.scale });
    },
    [src, frame, center, zoom],
  );

  const zoomTo = useCallback(
    (z: number) => {
      if (!src || !view) return;
      const nz = clamp(z, minZoom, MAX_ZOOM);
      // keep the middle of the frame where it is
      setCenter({ x: (frame.width / 2 - view.x) / view.scale, y: (frame.height / 2 - view.y) / view.scale });
      setZoom(nz);
    },
    [src, view, minZoom, frame],
  );

  // mouse wheel / trackpad zoom (needs a non-passive listener to stop the page from scrolling)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.0018));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, zoomTo]);

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const mid = pts.length === 2 ? { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } : pts[0];
    const dist = pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    if (view) setCenter({ x: (frame.width / 2 - view.x) / view.scale, y: (frame.height / 2 - view.y) / view.scale });
    gesture.current = { x: mid.x, y: mid.y, cx: view ? (frame.width / 2 - view.x) / view.scale : center.x, cy: view ? (frame.height / 2 - view.y) / view.scale : center.y, dist, zoom };
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (pts.length >= 2 && g.dist > 0) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      setZoom(clamp(g.zoom * (dist / g.dist), minZoom, MAX_ZOOM));
      return;
    }
    moveBy(e.clientX - g.x, e.clientY - g.y, { x: g.cx, y: g.cy }, zoom);
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else onPointerDown(e);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      moveBy(...moves[e.key]);
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.15);
    else if (e.key === '-') zoomTo(zoom / 1.15);
  }

  function rotate() {
    if (!source) return;
    const canvas = rotateRight(source.canvas);
    setSource({ canvas, scale: source.scale });
    setCenter({ x: canvas.width / 2, y: canvas.height / 2 });
    setZoom(1);
  }

  async function use() {
    if (!source || !view) return;
    setBusy(true);
    setUploadError(null);
    try {
      const blob = await renderPhoto(source.canvas, view, frame, shape);
      onDone(await uploadPhoto(blob));
    } catch (err) {
      setUploadError(errorText(err));
      setBusy(false);
    }
  }

  const soft = source && view ? sharpness(view, frame, shape, source.scale) < 0.6 : false;
  const previews = PREVIEWS[shape];

  return (
    <Modal
      title={title ?? PHOTO_SHAPES[shape].label}
      description={note ? `${note} · Drag to move, scroll or pinch to zoom.` : 'Drag to move, scroll or pinch to zoom.'}
      onClose={onCancel}
      size={shape === 'banner' ? 'xl' : 'lg'}
      busy={busy}
      footer={
        loadError ? (
          <Button onClick={onCancel}>Close</Button>
        ) : (
          <>
            <Button onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            <Button kind="primary" busy={busy} disabled={!view} onClick={() => void use()}>
              {busy ? 'Uploading…' : 'Use this photo'}
            </Button>
          </>
        )
      }
    >
      {loadError ? (
        <EmptyState icon={ImageOff} title="This photo could not be opened">
          {loadError}
        </EmptyState>
      ) : (
        <div className={`cropper cropper-${shape}`}>
          <div className="cropper-main">
            <div className="cropper-stage-wrap" ref={wrapRef}>
              {!source ? (
                <Spinner label="Opening photo…" />
              ) : (
                <div className="cropper-stage" style={{ width: frame.width, height: frame.height }}>
                  <canvas
                    ref={stageRef}
                    className="cropper-canvas"
                    tabIndex={0}
                    aria-label="Photo position. Use the arrow keys to move and + or − to zoom."
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onKeyDown={onKeyDown}
                  />
                  <div className="cropper-grid" aria-hidden />
                  {shape === 'category' ? <div className="cropper-circle" aria-hidden /> : null}
                </div>
              )}
            </div>
            <div className="cropper-tools">
              <IconButton icon={ZoomOut} label="Zoom out" size="sm" onClick={() => zoomTo(zoom / 1.2)} disabled={!view || zoom <= minZoom + 0.001} />
              <input
                type="range"
                className="range"
                min={minZoom}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                aria-label="Zoom"
                disabled={!view}
                onChange={(e) => zoomTo(Number(e.target.value))}
              />
              <IconButton icon={ZoomIn} label="Zoom in" size="sm" onClick={() => zoomTo(zoom * 1.2)} disabled={!view || zoom >= MAX_ZOOM} />
              <span className="cropper-tools-gap" />
              <Button size="sm" kind="ghost" icon={Expand} onClick={() => zoomTo(1)} disabled={!view}>
                Fill
              </Button>
              <Button size="sm" kind="ghost" icon={Maximize} onClick={() => zoomTo(minZoom)} disabled={!view || minZoom >= 0.999}>
                Whole photo
              </Button>
              <Button size="sm" kind="ghost" icon={RotateCw} onClick={rotate} disabled={!view}>
                Rotate
              </Button>
            </div>
            {shape === 'banner' ? <p className="field-hint">With a picture, the app shows only the picture: put any words inside it. Keep them away from the edges, small phones cut a little off.</p> : null}
            {soft ? (
              <Callout tone="warning" icon={TriangleAlert}>
                This photo is small for this size and may look soft in the app. A bigger photo will look sharper.
              </Callout>
            ) : null}
            {uploadError ? (
              <Callout tone="danger" icon={TriangleAlert} title="The photo was not uploaded">
                {uploadError}
              </Callout>
            ) : null}
          </div>
          {previews.length ? (
            <aside className="cropper-previews" aria-label="How it looks in the app">
              <span className="cropper-previews-title">In the app</span>
              {previews.map((p, i) => (
                <figure key={p.label} className="cropper-preview">
                  <canvas ref={(el) => void (previewRefs.current[i] = el)} className={p.round ? 'is-round' : undefined} />
                  <figcaption>{p.label}</figcaption>
                </figure>
              ))}
            </aside>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
