import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { rupee, weight } from '@/lib/format';
import type { Product } from '@/lib/types';
import { AddButton } from './AddButton';
import { ProductImage } from './ProductImage';
import { Badge, Ionicons, Price } from './ui';

export const showsPerKg = (p: Product) => ['FISH', 'SEAFOOD', 'CHICKEN', 'MUTTON'].includes(p.kind);

function openProduct(p: Product) {
  router.push({ pathname: '/product/[slug]', params: { slug: p.slug } });
}

function weightLine(p: Product) {
  const v = p.variants[0];
  if (!v) return '';
  const parts = [v.label];
  if (v.netWeightG !== v.grossWeightG) parts.push(`Net ~${weight(v.netWeightG)}`);
  else if (v.pieces) parts.push(v.pieces);
  return parts.join(' · ');
}

/** Tags shown on the photo: discount first, then one highlight. */
function ImageTags({ product }: { product: Product }) {
  return (
    <>
      {product.discountPercent > 0 && (
        <View style={styles.discount}>
          <Badge label={`${product.discountPercent}% OFF`} tone="green" style={styles.discountBadge} />
        </View>
      )}
      {product.isTodaysCatch ? (
        <View style={styles.tag}>
          <Badge label="Today's catch" tone="blue" icon="water" style={styles.tagBadge} />
        </View>
      ) : product.isBestseller ? (
        <View style={styles.tag}>
          <Badge label="Bestseller" tone="yellow" icon="star" style={styles.tagBadge} />
        </View>
      ) : null}
    </>
  );
}

/** Vertical card for horizontal rails (Today's catch, Bestsellers…) */
export function ProductRailCard({ product }: { product: Product }) {
  const v = product.variants[0];
  return (
    <Pressable
      onPress={() => openProduct(product)}
      style={({ pressed }) => [styles.rail, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={product.name}>
      <View>
        <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={styles.railImage} emojiSize={40} />
        <ImageTags product={product} />
      </View>
      <View style={styles.railBody}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.local} numberOfLines={1}>
          {product.localName ?? ' '}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {weightLine(product)}
        </Text>
        <View style={styles.railFooter}>
          <View style={styles.railPrice}>{v && <Price price={v.price} mrp={v.mrp} size="sm" />}</View>
          <AddButton product={product} block />
        </View>
      </View>
    </Pressable>
  );
}

/** Full-width row card for category & search lists */
export function ProductListCard({ product }: { product: Product }) {
  const v = product.variants[0];
  return (
    <Pressable
      onPress={() => openProduct(product)}
      style={({ pressed }) => [styles.list, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={product.name}>
      <View>
        <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={[styles.listImage, !product.inStock && { opacity: 0.55 }]} emojiSize={36} />
        <ImageTags product={product} />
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
        <Text style={styles.meta} numberOfLines={1}>
          {weightLine(product)}
        </Text>
        {product.ratingCount > 0 && (
          <View style={styles.rating}>
            <Ionicons name="star" size={12} color={colors.star} />
            <Text style={styles.ratingText}>
              {product.ratingAvg} <Text style={{ color: colors.textFaint }}>({product.ratingCount.toLocaleString('en-IN')})</Text>
            </Text>
          </View>
        )}
        <View style={styles.listFooter}>
          <View style={{ flex: 1, paddingRight: 6 }}>
            {v && <Price price={v.price} mrp={v.mrp} size="sm" />}
            {v && showsPerKg(product) && <Text style={styles.perKg}>{rupee(v.pricePerKg)}/kg</Text>}
            {!product.inStock && <Text style={styles.soldOut}>Sold out today</Text>}
          </View>
          <AddButton product={product} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  rail: { width: 168, height: 300, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...hairline },
  railImage: { width: '100%', height: 120 },
  railBody: { flex: 1, padding: spacing.md, paddingTop: 10 },
  railFooter: { marginTop: 'auto' },
  railPrice: { marginBottom: 10, minHeight: 22 },
  discount: { position: 'absolute', top: 8, left: 8 },
  discountBadge: { backgroundColor: '#fff' },
  tag: { position: 'absolute', bottom: 8, left: 8 },
  tagBadge: { backgroundColor: 'rgba(255,255,255,0.94)' },
  name: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 19 },
  listName: { fontSize: 16, fontWeight: '700', color: colors.text, lineHeight: 21 },
  local: { fontSize: 13, color: colors.ocean, marginTop: 2, fontWeight: '500' },
  meta: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
  perKg: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  soldOut: { fontSize: 12.5, color: colors.danger, fontWeight: '700', marginTop: 2 },
  list: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
    ...hairline,
  },
  listImage: { width: 112, height: 124, borderRadius: radius.md },
  listBody: { flex: 1 },
  listFooter: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 'auto', paddingTop: 8 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  ratingText: { fontSize: 12.5, color: colors.text, fontWeight: '600' },
});
