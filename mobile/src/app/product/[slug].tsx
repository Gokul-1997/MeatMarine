import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toCartItem } from '@/components/AddButton';
import { ProductRailCard, showsPerKg } from '@/components/ProductCard';
import { ProductImage } from '@/components/ProductImage';
import { ProductOptions } from '@/components/ProductOptions';
import { Badge, Button, ErrorView, Ionicons, SectionHeader, Skeleton, Stepper } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { rupee, SOURCE_LABEL } from '@/lib/format';
import { useProduct } from '@/lib/queries';
import type { Product } from '@/lib/types';
import { useIsLoggedIn } from '@/store/auth';
import { itemKey, useCart, useCartCount } from '@/store/cart';
import { useStoreId } from '@/store/location';

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data, isLoading, error, refetch } = useProduct(slug);

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface }}>
        <Skeleton height={280} radius={0} />
        <View style={{ padding: spacing.lg, gap: 12 }}>
          <Skeleton width="60%" height={26} />
          <Skeleton width="35%" height={16} />
          <Skeleton width="45%" height={28} style={{ marginTop: 8 }} />
          <Skeleton height={90} radius={radius.md} style={{ marginTop: 16 }} />
          <Skeleton height={60} radius={radius.md} />
          <Skeleton height={60} radius={radius.md} />
        </View>
      </View>
    );
  }
  if (error || !data) return <ErrorView message={errorMessage(error)} onRetry={refetch} />;
  return <ProductDetail key={data.product.id} product={data.product} related={data.related} />;
}

function ProductDetail({ product, related }: { product: Product; related: Product[] }) {
  const insets = useSafeAreaInsets();
  const loggedIn = useIsLoggedIn();
  const storeId = useStoreId();
  const cartCount = useCartCount();
  const firstInStock = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const defaultCut = product.cutOptions.find((c) => c.isDefault) ?? product.cutOptions[0] ?? null;
  const [variantId, setVariantId] = useState(firstInStock.id);
  const [cutId, setCutId] = useState<string | null>(defaultCut?.id ?? null);
  const [alertSet, setAlertSet] = useState(false);

  const key = itemKey(variantId, cutId);
  const inCart = useCart((s) => s.items.find((i) => i.key === key)?.quantity ?? 0);
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const variant = product.variants.find((v) => v.id === variantId)!;
  const cut = product.cutOptions.find((c) => c.id === cutId) ?? null;
  const item = toCartItem(product, variantId, cutId);
  const discount = item.mrp > item.price ? Math.round(((item.mrp - item.price) / item.mrp) * 100) : 0;

  async function notifyMe() {
    if (!loggedIn) return router.push('/login');
    try {
      await api(`/catalog/products/${product.id}/notify-me`, { method: 'POST', body: { storeId } });
      setAlertSet(true);
    } catch (e) {
      Alert.alert('Could not set reminder', errorMessage(e));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
              <Pressable hitSlop={10} accessibilityLabel="Share" onPress={() => Share.share({ message: `Check out fresh ${product.name} on Meat Marine! 🐟` })}>
                <Ionicons name="share-social-outline" size={22} color={colors.text} />
              </Pressable>
              <Pressable hitSlop={10} accessibilityLabel="Cart" onPress={() => router.navigate('/cart')}>
                <Ionicons name="basket-outline" size={24} color={colors.text} />
                {cartCount > 0 && (
                  <View style={styles.headerBadge}>
                    <Text style={styles.headerBadgeText}>{cartCount}</Text>
                  </View>
                )}
              </Pressable>
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View>
          <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={styles.hero} emojiSize={86} />
          <View style={styles.heroBadges}>
            {product.isTodaysCatch && <Badge label="Today's catch" tone="blue" icon="water" style={styles.heroBadge} />}
            {product.isBestseller && <Badge label="Bestseller" tone="yellow" icon="star" style={styles.heroBadge} />}
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.name}>{product.name}</Text>
          {product.localName ? <Text style={styles.local}>{product.localName}</Text> : null}

          <View style={styles.metaRow}>
            {product.ratingCount > 0 && (
              <View style={styles.rating}>
                <Ionicons name="star" size={13} color="#fff" />
                <Text style={styles.ratingText}>{product.ratingAvg}</Text>
              </View>
            )}
            {product.ratingCount > 0 && <Text style={styles.metaText}>{product.ratingCount.toLocaleString('en-IN')} ratings</Text>}
            {SOURCE_LABEL[product.source] ? <Text style={styles.metaText}>· {SOURCE_LABEL[product.source]}</Text> : null}
          </View>

          <View style={styles.priceCard}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.price}>{rupee(item.price)}</Text>
                {item.mrp > item.price && <Text style={styles.mrp}>{rupee(item.mrp)}</Text>}
                {discount > 0 && <Badge label={`${discount}% OFF`} tone="green" />}
              </View>
              <Text style={styles.priceFor}>
                for {variant.label}
                {cut ? ` · ${cut.name}` : ''}
              </Text>
            </View>
            {showsPerKg(product) && (
              <View style={styles.perKg}>
                <Text style={styles.perKgValue}>{rupee(variant.pricePerKg)}</Text>
                <Text style={styles.perKgLabel}>per kg</Text>
              </View>
            )}
          </View>

          {product.isTodaysCatch && product.catchNote ? (
            <View style={styles.catch}>
              <Ionicons name="boat-outline" size={20} color={colors.ocean} />
              <Text style={styles.catchNote}>{product.catchNote}</Text>
            </View>
          ) : null}

          <View style={{ marginTop: spacing.xl }}>
            <ProductOptions product={product} variantId={variantId} cutId={cutId} onVariant={setVariantId} onCut={setCutId} />
          </View>

          {product.description ? (
            <>
              <Text style={styles.sectionTitle}>About this product</Text>
              <Text style={styles.desc}>{product.description}</Text>
            </>
          ) : null}

          <Pressable style={styles.guarantee} onPress={() => router.push('/fair-weight')} accessibilityRole="button">
            <Ionicons name="shield-checkmark" size={26} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={styles.guaranteeTitle}>Fair Weight Guarantee</Text>
              <Text style={styles.guaranteeSub}>We weigh every order before packing. If it&apos;s short, the difference is refunded automatically.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
          </Pressable>
        </View>

        {related.length > 0 && (
          <View style={styles.related}>
            <SectionHeader title="You may also like" />
            <FlatList
              data={related}
              horizontal
              keyExtractor={(p) => p.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 2 }}
              renderItem={({ item: p }) => <ProductRailCard product={p} />}
            />
          </View>
        )}
      </ScrollView>

      {/* Sticky add-to-cart */}
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        {!product.inStock || !variant.inStock ? (
          alertSet ? (
            <View style={styles.alertSet}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={styles.alertSetText}>We&apos;ll notify you when it&apos;s back</Text>
            </View>
          ) : (
            <Button title="Notify me when available" icon="notifications-outline" variant="dark" size="lg" style={{ flex: 1 }} onPress={notifyMe} />
          )
        ) : inCart > 0 ? (
          <>
            <Stepper value={inCart} onChange={(v) => setQty(key, v)} />
            <Button title="View cart" size="lg" style={{ flex: 1 }} onPress={() => router.navigate('/cart')} right={<Ionicons name="arrow-forward" size={18} color="#fff" />} />
          </>
        ) : (
          <>
            <View style={styles.summary}>
              <Text style={styles.summaryPrice}>{rupee(item.price)}</Text>
              <Text style={styles.summaryText} numberOfLines={1}>
                {variant.label}
                {cut ? ` · ${cut.name}` : ''}
              </Text>
            </View>
            <Button title="Add to cart" icon="basket-outline" size="lg" style={{ flex: 1.3 }} onPress={() => add(item)} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: '100%', height: 280 },
  heroBadges: { position: 'absolute', left: spacing.lg, bottom: 32, flexDirection: 'row', gap: 6 },
  heroBadge: { backgroundColor: '#fff', paddingHorizontal: 9, paddingVertical: 4 },
  headerBadge: { position: 'absolute', top: -6, right: -9, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  headerBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  body: { padding: spacing.lg, paddingTop: spacing.xl, backgroundColor: colors.surface, marginTop: -20, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  name: { fontSize: 25, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  local: { fontSize: 15, color: colors.ocean, marginTop: 4, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm, flexWrap: 'wrap' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.success, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  ratingText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  metaText: { fontSize: 13.5, color: colors.textMuted, fontWeight: '500' },
  priceCard: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  price: { fontSize: 26, fontWeight: '800', color: colors.text },
  mrp: { fontSize: 15, color: colors.textFaint, textDecorationLine: 'line-through' },
  priceFor: { fontSize: 13.5, color: colors.textMuted, marginTop: 2 },
  perKg: { alignItems: 'flex-end', paddingLeft: spacing.md, borderLeftWidth: 1, borderLeftColor: colors.border },
  perKgValue: { fontSize: 16, fontWeight: '800', color: colors.text },
  perKgLabel: { fontSize: 12.5, color: colors.textMuted },
  catch: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.oceanSoft, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.lg },
  catchNote: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '600' },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.text, marginTop: spacing.xxl },
  desc: { fontSize: 15, color: colors.textMuted, lineHeight: 22, marginTop: 6 },
  guarantee: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: spacing.xl, backgroundColor: colors.successSoft, borderRadius: radius.md, padding: spacing.md },
  guaranteeTitle: { fontSize: 15, fontWeight: '800', color: colors.success },
  guaranteeSub: { fontSize: 13, color: colors.text, marginTop: 2, lineHeight: 18 },
  related: { marginTop: spacing.md, paddingTop: spacing.xl, backgroundColor: colors.background, paddingBottom: spacing.xl },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  summary: { flex: 1 },
  summaryPrice: { fontSize: 20, fontWeight: '800', color: colors.text },
  summaryText: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  alertSet: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  alertSetText: { fontWeight: '700', color: colors.success, fontSize: 15 },
});
