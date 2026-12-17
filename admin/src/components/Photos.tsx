import { useRef, useState, type DragEvent } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, RefreshCw, Star, Trash2, Upload } from 'lucide-react';
import { PHOTO_SHAPES, type PhotoShape } from '../media';
import { toast } from '../toast';
import { ImageCropper } from './ImageCropper';
import { Button, IconButton } from './ui';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';

function imageFiles(list: FileList | null | undefined) {
  return [...(list ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
}

/** Files dropped on an area: highlights it while files are dragged over. */
function useDropZone(onFiles: (files: File[]) => void, enabled = true) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: DragEvent) => enabled && [...e.dataTransfer.types].includes('Files');
  return {
    over,
    props: {
      onDragEnter: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setOver(true);
      },
      onDragOver: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      },
      onDragLeave: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = imageFiles(e.dataTransfer.files);
        if (files.length) onFiles(files);
        else toast('Drop a photo (JPG, PNG or WebP).', 'error');
      },
    },
  };
}

/**
 * The photos of one product. The first one is the cover (shown in lists and on the home screen).
 * New photos are cropped to the app's shape and uploaded at once; the list itself is saved with the product.
 */
export function ProductPhotos({
  value,
  onChange,
  max = 8,
  sample,
  name,
}: {
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  /** the sample photo the app shows while there are none */
  sample?: string | null;
  name: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [done, setDone] = useState(0);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const room = max - value.length;
  const drop = useDropZone((files) => add(files), room > 0);
  // the list as it will be after the photos being cropped are added
  const latest = useRef(value);
  latest.current = value;

  function add(files: File[]) {
    if (room <= 0) {
      toast(`A product can have ${max} photos. Remove one first.`, 'error');
      return;
    }
    if (files.length > room) toast(`Only ${room} more photo${room === 1 ? '' : 's'} can be added.`, 'error');
    setDone(0);
    setQueue(files.slice(0, room));
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= value.length || from === to) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  const total = done + queue.length;

  return (
    <div className={`photos ${drop.over ? 'is-drop' : ''}`} {...drop.props}>
      <div className="photo-grid">
        {value.map((url, i) => (
          <figure
            key={url}
            className={`photo ${i === 0 ? 'is-cover' : ''} ${dragFrom === i ? 'is-dragging' : ''}`}
            draggable
            onDragStart={(e) => {
              setDragFrom(i);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/x-photo', String(i));
            }}
            onDragEnd={() => setDragFrom(null)}
            onDragOver={(e) => {
              if (dragFrom !== null) e.preventDefault();
            }}
            onDrop={(e) => {
              if (dragFrom === null) return;
              e.preventDefault();
              e.stopPropagation();
              move(dragFrom, i);
              setDragFrom(null);
            }}
          >
            <img src={url} alt={i === 0 ? `${name}, cover photo` : `${name}, photo ${i + 1}`} draggable={false} />
            {i === 0 ? <span className="photo-badge">Cover</span> : null}
            <div className="photo-actions">
              {i > 0 ? <IconButton icon={Star} label="Make this the cover" size="sm" kind="secondary" onClick={() => move(i, 0)} /> : null}
              <IconButton icon={ArrowLeft} label="Move left" size="sm" kind="secondary" onClick={() => move(i, i - 1)} disabled={i === 0} />
              <IconButton icon={ArrowRight} label="Move right" size="sm" kind="secondary" onClick={() => move(i, i + 1)} disabled={i === value.length - 1} />
              <IconButton icon={Trash2} label="Remove photo" size="sm" kind="secondary" className="photo-remove" onClick={() => onChange(value.filter((_, j) => j !== i))} />
            </div>
          </figure>
        ))}
        {room > 0 ? (
          <button type="button" className={`photo-add ${value.length === 0 ? 'is-first' : ''}`} onClick={() => inputRef.current?.click()}>
            <ImagePlus aria-hidden size={value.length === 0 ? 28 : 22} strokeWidth={1.8} />
            <strong>{value.length === 0 ? 'Add photos' : 'Add photo'}</strong>
            <span>{value.length === 0 ? 'Click to choose, or drop photos here' : 'or drop here'}</span>
          </button>
        ) : null}
      </div>

      {value.length === 0 && sample ? (
        <div className="photo-sample">
          <img src={sample} alt="" />
          <p>
            <strong>The app shows this sample photo now.</strong> Customers trust a real photo of your own product more. A bright photo on a plain
            background works best.
          </p>
        </div>
      ) : (
        <p className="field-hint">
          The first photo is the cover in the app. Drag photos to change the order. Up to {max} photos, cropped to the app’s {PHOTO_SHAPES.product.aspect === 4 / 3 ? '4:3' : ''} shape.
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = imageFiles(e.target.files);
          e.target.value = '';
          if (files.length) add(files);
        }}
      />

      {queue[0] ? (
        <ImageCropper
          key={`${queue[0].name}-${queue.length}`}
          file={queue[0]}
          shape="product"
          title={`Photo for ${name || 'this product'}`}
          note={total > 1 ? `Photo ${done + 1} of ${total}` : undefined}
          onCancel={() => {
            setQueue((q) => q.slice(1));
            setDone((d) => d + 1);
          }}
          onDone={(media) => {
            const next = [...latest.current, media.url].slice(0, max);
            latest.current = next;
            onChange(next);
            setQueue((q) => q.slice(1));
            setDone((d) => d + 1);
          }}
        />
      ) : null}
    </div>
  );
}

/** One picture (category or banner): shows it in its shape, with change and remove. */
export function PhotoField({
  value,
  onChange,
  shape,
  label,
  emptyText,
  fallback,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  shape: Exclude<PhotoShape, 'product'>;
  label: string;
  emptyText: string;
  /** shown (marked "Sample") when there is no picture */
  fallback?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const drop = useDropZone((files) => setFile(files[0]));
  const shown = value ?? fallback ?? null;
  return (
    <div className={`photo-field photo-field-${shape} ${drop.over ? 'is-drop' : ''}`} {...drop.props}>
      <div className="photo-field-box" style={{ aspectRatio: String(PHOTO_SHAPES[shape].aspect) }}>
        {shown ? <img src={shown} alt="" /> : <ImagePlus aria-hidden size={26} strokeWidth={1.6} />}
        {!value && fallback ? <span className="photo-badge is-sample">Sample</span> : null}
      </div>
      <div className="photo-field-side">
        <strong>{label}</strong>
        <span className="field-hint">{value ? 'Drop a new photo here to change it.' : emptyText}</span>
        <div className="button-row">
          <Button size="sm" icon={value ? RefreshCw : Upload} onClick={() => inputRef.current?.click()}>
            {value ? 'Change' : 'Upload photo'}
          </Button>
          {value ? (
            <Button size="sm" kind="danger-ghost" icon={Trash2} onClick={() => onChange(null)}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const f = imageFiles(e.target.files)[0];
          e.target.value = '';
          if (f) setFile(f);
        }}
      />
      {file ? (
        <ImageCropper
          file={file}
          shape={shape}
          onCancel={() => setFile(null)}
          onDone={(media) => {
            onChange(media.url);
            setFile(null);
          }}
        />
      ) : null}
    </div>
  );
}
