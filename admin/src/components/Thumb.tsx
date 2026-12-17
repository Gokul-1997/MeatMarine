import { Beef, ChefHat, Drumstick, Egg, Fish, Shell } from 'lucide-react';
import { sampleCategoryPhoto, sampleProductPhoto } from '../placeholders';
import type { Icon } from './ui';

const KIND_ICON: Record<string, Icon> = {
  FISH: Fish,
  DRY_FISH: Fish,
  SEAFOOD: Shell,
  CHICKEN: Drumstick,
  MUTTON: Beef,
  EGG: Egg,
  READY_TO_COOK: ChefHat,
};

/**
 * A product picture: the shop's own photo, else the sample photo the app shows (dashed edge, "Sample" on bigger
 * ones), else a drawing of the kind of product.
 */
export function ProductThumb({
  imageUrl,
  slug,
  kind,
  size = 44,
  className,
}: {
  imageUrl?: string | null;
  slug?: string | null;
  kind?: string | null;
  size?: number;
  className?: string;
}) {
  const sample = imageUrl ? null : sampleProductPhoto(slug);
  const src = imageUrl || sample;
  const I = KIND_ICON[kind ?? 'FISH'] ?? Fish;
  return (
    <span
      className={`thumb ${sample ? 'is-sample' : ''} ${src ? '' : 'is-empty'} ${className ?? ''}`}
      style={{ width: size, height: size }}
      title={sample ? 'Sample photo – add your own on the product page' : undefined}
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <I aria-hidden size={Math.round(size * 0.45)} strokeWidth={1.8} />}
      {sample && size >= 64 ? <span className="thumb-tag">Sample</span> : null}
    </span>
  );
}

/** A category picture in a circle, like the app's home screen. */
export function CategoryThumb({ imageUrl, slug, color, size = 44 }: { imageUrl?: string | null; slug?: string; color?: string | null; size?: number }) {
  const sample = imageUrl ? null : sampleCategoryPhoto(slug);
  const src = imageUrl || sample;
  return (
    <span className={`thumb thumb-round ${sample ? 'is-sample' : ''}`} style={{ width: size, height: size, background: color ?? undefined }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Fish aria-hidden size={Math.round(size * 0.45)} strokeWidth={1.8} />}
    </span>
  );
}
