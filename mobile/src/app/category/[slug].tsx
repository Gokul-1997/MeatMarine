import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ProductListCard } from '@/components/ProductCard';
import { ProductImage } from '@/components/ProductImage';
import { EmptyState, ErrorView, Ionicons, Skeleton, tap } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { categoryPhoto } from '@/lib/photos';
import { useCategories, useCategoryProducts } from '@/lib/queries';
import type { Category, Product } from '@/lib/types';

type Filter = { key: string; label: string; test: (p: Product) => boolean };

const FILTERS: Filter[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'catch', label: "Today's catch", test: (p) => p.isTodaysCatch },
  { key: 'best', label: 'Bestsellers', test: (p) => p.isBestseller },
  { key: 'offer', label: 'Big offers', test: (p) => p.discountPercent >= 15 },
  { key: 'sea', label: 'Sea fish', test: (p) => p.source === 'SEA' },
  { key: 'river', label: 'River fish', test: (p) => p.source === 'RIVER' },
  { key: 'farm', label: 'Farm', test: (p) => p.source === 'FARM' },
  { key: 'country', label: 'Country', test: (p) => p.source === 'COUNTRY' },
];

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch, isRefetching } = useCategoryProducts(slug);
  // The category list is usually cached from the home screen, so the header can show before the products arrive.
  const { data: cats } = useCategories();
  const category = data?.category ?? cats?.categories.find((c) => c.slug === slug);
  const tint = category?.color ?? colors.surfaceMuted;
  const [filter, setFilter] = useState('all');

  const products = useMemo(() => data?.products ?? [], [data]);
  // only offer filters that actually match something in this category
  const filters = useMemo(() => FILTERS.filter((f) => f.key === 'all' || products.some(f.test)), [products]);
  const active = filters.find((f) => f.key === filter) ?? filters[0];
  const visible = products.filter(active.test);
  // A different product photo on each filter where possible, so the round tiles don't all look the same.
  const samples = useMemo(() => {
    const used = new Set<string>();
    const out: Record<string, Product | undefined> = {};
    for (const f of filters) {
      if (f.key === 'all') continue;
      const pick = products.find((p) => f.test(p) && !used.has(p.id)) ?? products.find(f.test);
      if (pick) used.add(pick.id);
      out[f.key] = pick;
    }
    return out;
  }, [filters, products]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.bar, { paddingTop: insets.top + 4, backgroundColor: tint }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          hitSlop={10}
          style={styles.barBtn}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {category?.name ?? ''}
          </Text>
          {category?.localName ? <Text style={styles.local}>{category.localName}</Text> : null}
        </View>
        <Pressable onPress={() => router.push('/search')} hitSlop={10} style={styles.barBtn} accessibilityRole="button" accessibilityLabel="Search">
          <Ionicons name="search" size={23} color={colors.text} />
        </Pressable>
      </View>

      {isLoading ? (
        <View>
          <View style={[styles.tiles, { backgroundColor: tint }]}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.tile}>
                <Skeleton width={70} height={70} radius={35} />
                <Skeleton width={54} height={11} style={{ marginTop: 9 }} />
              </View>
            ))}
          </View>
          <View style={{ padding: spacing.lg, gap: spacing.lg }}>
            {[0, 1].map((i) => (
              <View key={i} style={styles.skeletonCard}>
                <Skeleton height={196} radius={0} />
                <View style={{ padding: spacing.lg, gap: 10 }}>
                  <Skeleton width="65%" height={18} />
                  <Skeleton width="40%" height={13} />
                  <Skeleton width="30%" height={20} style={{ marginTop: 4 }} />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : error ? (
        <ErrorView message={errorMessage(error)} error={error} onRetry={refetch} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ paddingBottom: CART_BAR_SPACE + 40 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.text} />}
          ListHeaderComponent={
            <View style={{ backgroundColor: tint }}>
              {/* keeps the colour behind the list when it is pulled down */}
              <View style={[styles.overscroll, { backgroundColor: tint }]} />
              {filters.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
                  {filters.map((f) => (
                    <FilterTile
                      key={f.key}
                      filter={f}
                      category={category}
                      sample={samples[f.key]}
                      selected={active.key === f.key}
                      onPress={() => setFilter(f.key)}
                    />
                  ))}
                </ScrollView>
              )}
              <View style={styles.sheet}>
                <Text style={styles.count}>
                  {visible.length} item{visible.length === 1 ? '' : 's'} available
                </Text>
                <View style={styles.countLine} />
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cardWrap}>
              <ProductListCard product={item} />
            </View>
          )}
          ListEmptyComponent={<EmptyState icon="fish-outline" tone="neutral" title="Nothing here right now" message="Fresh stock arrives every morning. Please check back soon!" />}
        />
      )}
      <CartBar inset />
    </View>
  );
}

/** Round photo filter, like the sub-category picker in shop apps. */
function FilterTile({
  filter,
  category,
  sample,
  selected,
  onPress,
}: {
  filter: Filter;
  category: Category | undefined;
  sample: Product | undefined;
  selected: boolean;
  onPress: () => void;
}) {
  const allPhoto = category?.imageUrl ? { uri: category.imageUrl } : categoryPhoto(category?.slug);
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={styles.tile}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={filter.label}>
      <View style={[styles.ring, selected && styles.ringOn]}>
        {sample ? (
          <ProductImage uri={sample.imageUrl} kind={sample.kind} slug={sample.slug} style={styles.tileImage} emojiSize={28} />
        ) : allPhoto ? (
          <Image source={allPhoto} style={styles.tileImage} contentFit="cover" />
        ) : (
          <View style={[styles.tileImage, styles.tileEmoji]}>
            <Text style={{ fontSize: 30 }}>{category?.emoji ?? '🐟'}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.tileLabel, selected && styles.tileLabelOn]} numberOfLines={1}>
        {filter.label}
      </Text>
      <View style={[styles.underline, selected && { backgroundColor: colors.primary }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  barBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  local: { fontSize: 13, color: colors.textMuted, marginTop: 1 },

  overscroll: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  tiles: { flexDirection: 'row', gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  tile: { width: 86, alignItems: 'center' },
  ring: { padding: 3, borderRadius: 40, backgroundColor: '#fff', borderWidth: 2, borderColor: '#fff' },
  ringOn: { borderColor: colors.primary },
  tileImage: { width: 66, height: 66, borderRadius: 33 },
  tileEmoji: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted },
  tileLabel: { fontSize: 12.5, color: colors.text, marginTop: 7, fontWeight: '500' },
  tileLabelOn: { color: colors.primaryDark, fontWeight: '700' },
  underline: { height: 3, width: 34, borderRadius: 2, marginTop: 6, backgroundColor: 'transparent' },

  sheet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  count: { fontSize: 14, color: colors.text, fontWeight: '600' },
  countLine: { flex: 1, height: 1, backgroundColor: colors.borderStrong },
  cardWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, backgroundColor: colors.background },
  skeletonCard: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
});
