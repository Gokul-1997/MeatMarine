import { router, Stack, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Alert, Animated, Dimensions, FlatList, Pressable, Share, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toCartItem } from '@/components/AddButton';
import { DeliveryHint } from '@/components/DeliveryHint';
import { Fade } from '@/components/Fade';
import { ProductRailCard, showsPerKg } from '@/components/ProductCard';
import { ProductImage } from '@/components/ProductImage';
import { ProductOptions } from '@/components/ProductOptions';
import { Badge, Button, ErrorView, Ionicons, Price, SectionHeader, Skeleton, Stepper, type IconName } from '@/components/ui';
import { colors, radius, shadow, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { netWeightFor, rupee, SOURCE_LABEL, splitLabel, weight } from '@/lib/format';
import { useProduct } from '@/lib/queries';
import type { Product } from '@/lib/types';
import { useIsLoggedIn } from '@/store/auth';
import { itemKey, useCart, useCartCount } from '@/store/cart';
import { useStoreId } from '@/store/location';

const HERO_H = Math.round(Dimensions.get('window').width * 0.86);

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data, isLoading, error, refetch } = useProduct(slug);

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface }}>
        <Stack.Screen options={{ headerShown: false }} />
        <Skeleton height={HERO_H} radius={0} />
        <View style={{ padding: spacing.lg, gap: 12 }}>
          <Skeleton width="60%" height={26} />
          <Skeleton width="35%" height={16} />
          <Skeleton height={70} radius={radius.md} style={{ marginTop: 8 }} />
          <Skeleton width="45%" height={28} />
          <Skeleton height={60} radius={radius.md} />
        </View>
        <TopButtons />
      </View>
    );
  }
  if (error || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Stack.Screen options={{ headerShown: false }} />
        <ErrorView message={errorMessage(error)} error={error} onRetry={refetch} />
        <TopButtons />
      </View>
    );
  }
  return <ProductDetail key={data.product.id} product={data.product} related={data.related} />;
}

/** Back, share and cart buttons floating over the photo. */
function TopButtons({ product }: { product?: Product }) {
  const insets = useSafeAreaInsets();
  const cartCount = useCartCount();
  return (
    <View style={[styles.topButtons, { top: insets.top + 6 }]} pointerEvents="box-none">
      <Pressable
        style={styles.circle}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
        <Ionicons name="arrow-back" size={22} color={colors.text} />
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {product ? (
          <Pressable
            style={styles.circle}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Share"
            onPress={() => Share.share({ message: `Check out fresh ${product.name} on Meat Marine! 🐟` })}>
            <Ionicons name="share-social-outline" size={20} color={colors.text} />
          </Pressable>
        ) : null}
        <Pressable style={styles.circle} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Cart, ${cartCount} items`} onPress={() => router.navigate('/cart')}>
          <Ionicons name="basket-outline" size={22} color={colors.text} />
          {cartCount > 0 && (
            <View style={styles.cartBadge}>
              <Text style={styles.cartBadgeText}>{cartCount}</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function ProductDetail({ product, related }: { product: Product; related: Product[] }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const loggedIn = useIsLoggedIn();
  const storeId = useStoreId();
  const firstInStock = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const defaultCut = product.cutOptions.find((c) => c.isDefault) ?? product.cutOptions[0] ?? null;
  const [variantId, setVariantId] = useState(firstInStock.id);
  const [cutId, setCutId] = useState<string | null>(defaultCut?.id ?? null);
  const [alertSet, setAlertSet] = useState(false);

  // A white bar with the name fades in behind the buttons once the photo scrolls away.
  const [scrollY] = useState(() => new Animated.Value(0));
  const [solidHeader, setSolidHeader] = useState(false);
  const headerOpacity = scrollY.interpolate({ inputRange: [HERO_H - 160, HERO_H - 80], outputRange: [0, 1], extrapolate: 'clamp' });
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: true,
    listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => setSolidHeader(e.nativeEvent.contentOffset.y > HERO_H - 120),
  });

  const key = itemKey(variantId, cutId);
  const inCart = useCart((s) => s.items.find((i) => i.key === key)?.quantity ?? 0);
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const variant = product.variants.find((v) => v.id === variantId)!;
  const cut = product.cutOptions.find((c) => c.id === cutId) ?? null;
  const item = toCartItem(product, variantId, cutId);
  const net = netWeightFor(variant.grossWeightG, variant.netWeightG, cut?.yieldPercent);
  const soldOut = !product.inStock || !variant.inStock;

  // "500 g" / "2 pcs (600-800 g)" are weights; "6 pcs" / "4 legs" are counts that already say how many pieces.
  const isWeight = /\d\s*k?g\b/i.test(variant.label);
  const facts: { icon: IconName; value: string; label: string }[] = [
    {
      icon: 'scale-outline',
      value: variant.label.match(/\(([^)]+)\)/)?.[1] ?? variant.label,
      label: net !== variant.grossWeightG ? `Net ~${weight(net)}` : isWeight ? 'Net weight' : 'Pack size',
    },
  ];
  if (variant.pieces && isWeight) facts.push({ icon: 'grid-outline', value: variant.pieces, label: 'Pieces' });
  if (variant.serves) facts.push({ icon: 'people-outline', value: `${variant.serves} ${variant.serves === 1 ? 'person' : 'people'}`, label: 'Serves' });

  const fresh = ['FISH', 'SEAFOOD', 'CHICKEN', 'MUTTON', 'READY_TO_COOK'].includes(product.kind);
  const promises = [
    product.cutOptions.length > 0 && 'Cleaned and cut the way you choose',
    'Weighed before packing. Short weight is refunded',
    fresh && 'Packed chilled at 0–4°C',
    ['FISH', 'SEAFOOD', 'DRY_FISH'].includes(product.kind) && 'No formalin, no ammonia',
  ].filter(Boolean) as string[];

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
      <Stack.Screen options={{ headerShown: false }} />
      {/* White clock and battery over the photo, only while this screen is showing. */}
      {focused ? <StatusBar style={solidHeader ? 'dark' : 'light'} /> : null}
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: 150 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}>
        <View>
          <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={[styles.hero, { height: HERO_H }]} emojiSize={90} />
          <Fade color="#000000" to="bottom" from={0.34} style={{ height: insets.top + 70 }} />
          <View style={styles.heroBadges}>
            {soldOut && <Badge label="Sold out today" tone="dark" icon="time-outline" style={styles.heroBadge} />}
            {product.isTodaysCatch && <Badge label="Today's catch" tone="blue" icon="water" style={[styles.heroBadge, { backgroundColor: '#fff' }]} />}
            {product.isBestseller && <Badge label="Bestseller" tone="yellow" icon="star" style={styles.heroBadge} />}
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.name}>{product.name}</Text>
          {product.localName ? <Text style={styles.local}>{product.localName}</Text> : null}

          {product.ratingCount > 0 || SOURCE_LABEL[product.source] ? (
            <View style={styles.metaRow}>
              {product.ratingCount > 0 && (
                <View style={styles.rating}>
                  <Ionicons name="star" size={12} color="#fff" />
                  <Text style={styles.ratingText}>{product.ratingAvg}</Text>
                </View>
              )}
              {product.ratingCount > 0 && <Text style={styles.metaText}>{product.ratingCount.toLocaleString('en-IN')} ratings</Text>}
              {SOURCE_LABEL[product.source] ? (
                <Text style={styles.metaText}>
                  {product.ratingCount > 0 ? '·  ' : ''}
                  {SOURCE_LABEL[product.source]}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.facts}>
            {facts.map((f, i) => (
              <View key={f.icon} style={[styles.fact, i > 0 && styles.factDivider]}>
                <Ionicons name={f.icon} size={20} color={colors.textMuted} />
                <Text style={styles.factValue} numberOfLines={1} adjustsFontSizeToFit>
                  {f.value}
                </Text>
                <Text style={styles.factLabel} numberOfLines={1}>
                  {f.label}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.priceBlock}>
            <Price price={item.price} mrp={item.mrp} size="lg" />
            <Text style={styles.priceNote}>
              {showsPerKg(product) ? `${rupee(variant.pricePerKg)}/kg  ·  ` : ''}Incl. of all taxes
            </Text>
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

          <Text style={styles.sectionTitle}>What you get</Text>
          <View style={styles.promises}>
            {promises.map((p) => (
              <View key={p} style={styles.promise}>
                <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                <Text style={styles.promiseText}>{p}</Text>
              </View>
            ))}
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
              contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 4 }}
              renderItem={({ item: p }) => <ProductRailCard product={p} width={210} />}
            />
          </View>
        )}
      </Animated.ScrollView>

      <Animated.View pointerEvents="none" style={[styles.headerBar, { height: insets.top + 56, paddingTop: insets.top, opacity: headerOpacity }]}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {product.name}
        </Text>
      </Animated.View>
      <TopButtons product={product} />

      {/* Sticky add-to-cart */}
      <View style={styles.bottom}>
        {!soldOut ? <DeliveryHint style={styles.bottomHint} /> : null}
        <View style={[styles.bottomRow, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {soldOut ? (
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
              <Stepper value={inCart} tone="solid" onChange={(v) => setQty(key, v)} style={{ height: 52, width: 128 }} />
              <Button title="View cart" size="lg" style={{ flex: 1 }} onPress={() => router.navigate('/cart')} right={<Ionicons name="arrow-forward" size={18} color="#fff" />} />
            </>
          ) : (
            <>
              <View style={styles.summary}>
                <Text style={styles.summaryPrice}>{rupee(item.price)}</Text>
                <Text style={styles.summaryText} numberOfLines={1}>
                  {splitLabel(variant.label)[0]}
                  {cut ? ` · ${cut.name}` : ''}
                </Text>
              </View>
              <Button title="Add to cart" icon="basket-outline" size="lg" style={{ flex: 1.35 }} onPress={() => add(item)} />
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topButtons: { position: 'absolute', left: spacing.lg, right: spacing.lg, flexDirection: 'row', justifyContent: 'space-between' },
  headerBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
    paddingLeft: spacing.lg + 42 + spacing.md,
    paddingRight: spacing.lg + 94 + spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  circle: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.96)', alignItems: 'center', justifyContent: 'center', ...shadow },
  cartBadge: { position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1.5, borderColor: '#fff' },
  cartBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },

  hero: { width: '100%' },
  heroBadges: { position: 'absolute', left: spacing.lg, bottom: 34, flexDirection: 'row', gap: 6 },
  heroBadge: { paddingHorizontal: 9, paddingVertical: 4 },
  body: { padding: spacing.lg, paddingTop: spacing.xl, backgroundColor: colors.surface, marginTop: -22, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  name: { fontSize: 24, fontWeight: '700', color: colors.text, letterSpacing: -0.4 },
  local: { fontSize: 15, color: colors.ocean, marginTop: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm, flexWrap: 'wrap' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.success, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  ratingText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  metaText: { fontSize: 13.5, color: colors.textMuted },

  facts: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, paddingVertical: 12, marginTop: spacing.lg },
  fact: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  factDivider: { borderLeftWidth: 1, borderLeftColor: colors.borderStrong },
  factValue: { fontSize: 14.5, fontWeight: '700', color: colors.text, marginTop: 5 },
  factLabel: { fontSize: 12, color: colors.textMuted, marginTop: 1 },

  priceBlock: { marginTop: spacing.lg },
  priceNote: { fontSize: 12.5, color: colors.textMuted, marginTop: 3 },
  catch: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.oceanSoft, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.lg },
  catchNote: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '600' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: spacing.xxl },
  promises: { marginTop: spacing.md, gap: 10 },
  promise: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  promiseText: { flex: 1, fontSize: 14.5, color: colors.text },
  desc: { fontSize: 15, color: colors.textMuted, lineHeight: 22, marginTop: 6 },
  guarantee: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: spacing.xl, backgroundColor: colors.successSoft, borderRadius: radius.md, padding: spacing.md },
  guaranteeTitle: { fontSize: 15, fontWeight: '700', color: colors.success },
  guaranteeSub: { fontSize: 13, color: colors.text, marginTop: 2, lineHeight: 18 },
  related: { marginTop: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.xl, borderTopWidth: 8, borderTopColor: colors.background },

  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  bottomHint: { backgroundColor: colors.surfaceMuted, paddingHorizontal: spacing.lg, paddingVertical: 8 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  summary: { flex: 1 },
  summaryPrice: { fontSize: 21, fontWeight: '700', color: colors.text },
  summaryText: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  alertSet: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  alertSetText: { fontWeight: '700', color: colors.success, fontSize: 15 },
});
