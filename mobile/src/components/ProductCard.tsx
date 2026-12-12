import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, softShadow, spacing } from '@/constants/theme';
import { rupee, weight } from '@/lib/format';
import type { Product } from '@/lib/types';
import { AddButton } from './AddButton';
import { DeliveryHint } from './DeliveryHint';
import { ProductImage } from './ProductImage';
import { Ionicons, Price, type IconName } from './ui';

export const showsPerKg = (p: Product) => ['FISH', 'SEAFOOD', 'CHICKEN', 'MUTTON'].includes(p.kind);

function openProduct(p: Product) {
  router.push({ pathname: '/product/[slug]', params: { slug: p.slug } });
}

/** "500 g  |  Net ~410 g  |  Serves 2" for the first size */
export function metaParts(p: Product) {
  const v = p.variants[0];
  if (!v) return [];
  const parts = [v.label];
  if (v.netWeightG !== v.grossWeightG) parts.push(`Net ~${weight(v.netWeightG)}`);
  else if (v.pieces) parts.push(v.pieces);
  if (v.serves) parts.push(`Serves ${v.serves}`);
  return parts;
}

function Meta({ product, style }: { product: Product; style?: object }) {
  const parts = metaParts(product);
  if (!parts.length) return null;
  return (
    <Text style={[styles.meta, style]} numberOfLines={1}>
      {parts.map((part, i) => (
        <Text key={i}>
          {i > 0 ? <Text style={styles.sep}>{'  |  '}</Text> : null}
          {part}
        </Text>
      ))}
    </Text>
  );
}

/** One label on the photo: sold out first, then today's catch, then bestseller. */
function PhotoTag({ product }: { product: Product }) {
  let tag: { label: string; icon: IconName; fg: string; bg: string } | null = null;
  if (!product.inStock) tag = { label: 'Sold out today', icon: 'time-outline', fg: '#fff', bg: 'rgba(26,28,33,0.78)' };
  else if (product.isTodaysCatch) tag = { label: "Today's catch", icon: 'water', fg: colors.ocean, bg: 'rgba(255,255,255,0.95)' };
  else if (product.isBestseller) tag = { label: 'Bestseller', icon: 'star', fg: '#8A6100', bg: 'rgba(255,247,217,0.97)' };
  if (!tag) return null;
  return (
    <View style={[styles.tag, { backgroundColor: tag.bg }]}>
      <Ionicons name={tag.icon} size={12} color={tag.fg} />
      <Text style={[styles.tagText, { color: tag.fg }]}>{tag.label}</Text>
    </View>
  );
}

/** Home and "you may also like" carousels: big photo with a "+" on its corner, details below. */
export function ProductRailCard({ product, width = 236 }: { product: Product; width?: number }) {
  const v = product.variants[0];
  return (
    <Pressable
      onPress={() => openProduct(product)}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={product.name}>
      <View>
        <ProductImage
          uri={product.imageUrl}
          kind={product.kind}
          slug={product.slug}
          style={[styles.railImage, { height: Math.round(width * 0.74) }, !product.inStock && styles.dim]}
          emojiSize={46}
        />
        <PhotoTag product={product} />
        <AddButton product={product} variant="overlay" style={styles.railAdd} />
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {product.name}
      </Text>
      {product.localName ? (
        <Text style={styles.local} numberOfLines={1}>
          {product.localName}
        </Text>
      ) : null}
      <Meta product={product} />
      {v ? <Price price={v.price} mrp={v.mrp} size="sm" style={styles.price} /> : null}
      <DeliveryHint style={styles.hint} />
    </Pressable>
  );
}

/** Category pages: full-width card with a large photo, like a shop window. */
export function ProductListCard({ product }: { product: Product }) {
  const v = product.variants[0];
  return (
    <Pressable
      onPress={() => openProduct(product)}
      style={({ pressed }) => [styles.list, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={product.name}>
      <View>
        <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={[styles.listImage, !product.inStock && styles.dim]} emojiSize={52} />
        <PhotoTag product={product} />
      </View>
      <View style={styles.listBody}>
        <Text style={styles.listName} numberOfLines={2}>
          {product.name}
        </Text>
        {product.localName ? (
          <Text style={styles.local} numberOfLines={1}>
            {product.localName}
          </Text>
        ) : null}
        <Meta product={product} style={{ marginTop: 6 }} />
        <View style={styles.listFooter}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            {v ? <Price price={v.price} mrp={v.mrp} size="md" /> : null}
            {v && showsPerKg(product) ? <Text style={styles.perKg}>{rupee(v.pricePerKg)}/kg</Text> : null}
          </View>
          <AddButton product={product} />
        </View>
      </View>
      <DeliveryHint style={styles.listHint} />
    </Pressable>
  );
}

/** Search results: compact row so more results fit on the screen. */
export function ProductRowCard({ product }: { product: Product }) {
  const v = product.variants[0];
  return (
    <Pressable
      onPress={() => openProduct(product)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={product.name}>
      <View>
        <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={[styles.rowImage, !product.inStock && styles.dim]} emojiSize={34} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={2}>
          {product.name}
        </Text>
        {product.localName ? (
          <Text style={styles.local} numberOfLines={1}>
            {product.localName}
          </Text>
        ) : null}
        <Meta product={product} />
        <View style={styles.rowFooter}>
          <View style={{ flex: 1, paddingRight: 6 }}>
            {v ? <Price price={v.price} mrp={v.mrp} size="sm" /> : null}
            {!product.inStock ? <Text style={styles.soldOut}>Sold out today</Text> : null}
          </View>
          <AddButton product={product} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.9 },
  dim: { opacity: 0.55 },
  tag: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  tagText: { fontSize: 12, fontWeight: '700' },

  railImage: { width: '100%', borderRadius: radius.md },
  railAdd: { position: 'absolute', right: 10, bottom: 10 },
  name: { fontSize: 15.5, fontWeight: '600', color: colors.text, lineHeight: 20, marginTop: 10 },
  local: { fontSize: 13, color: colors.ocean, marginTop: 2 },
  meta: { fontSize: 12.5, color: colors.textMuted, marginTop: 5 },
  sep: { color: colors.borderStrong },
  price: { marginTop: 6 },
  hint: { marginTop: 7 },

  // shadow on the card, rounding on the photo: iOS drops shadows from views that clip
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, ...softShadow },
  listImage: { width: '100%', height: 196, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  listBody: { paddingHorizontal: spacing.lg, paddingTop: 14, paddingBottom: 14 },
  listName: { fontSize: 17, fontWeight: '600', color: colors.text, lineHeight: 22 },
  listFooter: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 10 },
  perKg: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  listHint: { paddingHorizontal: spacing.lg, paddingVertical: 11, borderTopWidth: 1, borderTopColor: colors.border },

  row: { flexDirection: 'row', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, ...softShadow },
  rowImage: { width: 96, height: 104, borderRadius: radius.md },
  rowName: { fontSize: 15.5, fontWeight: '600', color: colors.text, lineHeight: 20 },
  rowFooter: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 'auto', paddingTop: 8 },
  soldOut: { fontSize: 12.5, color: colors.danger, fontWeight: '600', marginTop: 2 },
});
