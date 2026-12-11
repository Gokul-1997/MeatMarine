import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ProductListCard } from '@/components/ProductCard';
import { Chip, EmptyState, ErrorView, Ionicons, Skeleton } from '@/components/ui';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { useCategoryProducts } from '@/lib/queries';
import type { Product } from '@/lib/types';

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
  const { data, isLoading, error, refetch, isRefetching } = useCategoryProducts(slug);
  const [filter, setFilter] = useState('all');

  const products = useMemo(() => data?.products ?? [], [data]);
  // only offer filters that actually match something in this category
  const filters = useMemo(() => FILTERS.filter((f) => f.key === 'all' || products.some(f.test)), [products]);
  const active = filters.find((f) => f.key === filter) ?? filters[0];
  const visible = products.filter(active.test);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ alignItems: 'center' }}>
              <Text style={styles.title}>{data?.category.name ?? ''}</Text>
              {data?.category.localName ? <Text style={styles.subtitle}>{data.category.localName}</Text> : null}
            </View>
          ),
          headerRight: () => (
            <Pressable onPress={() => router.push('/search')} hitSlop={10} accessibilityLabel="Search">
              <Ionicons name="search" size={23} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      {isLoading ? (
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <Skeleton width={112} height={124} radius={radius.md} />
              <View style={{ flex: 1, gap: 10 }}>
                <Skeleton width="70%" height={16} />
                <Skeleton width="45%" height={13} />
                <Skeleton width="55%" height={13} />
                <Skeleton width="35%" height={18} style={{ marginTop: 'auto' }} />
              </View>
            </View>
          ))}
        </View>
      ) : error ? (
        <ErrorView message={errorMessage(error)} onRetry={refetch} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.md, paddingBottom: CART_BAR_SPACE + 40 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.primary} />}
          ListHeaderComponent={
            <View>
              {filters.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.filterBar}>
                  {filters.map((f) => (
                    <Chip key={f.key} label={f.label} selected={active.key === f.key} onPress={() => setFilter(f.key)} />
                  ))}
                </ScrollView>
              )}
              <Text style={styles.count}>
                {visible.length} item{visible.length === 1 ? '' : 's'}
              </Text>
            </View>
          }
          renderItem={({ item }) => <ProductListCard product={item} />}
          ListEmptyComponent={<EmptyState title="Nothing here right now" message="Fresh stock arrives every morning. Please check back soon!" />}
        />
      )}
      <CartBar inset />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  filterBar: { marginHorizontal: -spacing.lg },
  filters: { gap: 8, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  count: { fontSize: 13, color: colors.textMuted, fontWeight: '600', marginTop: spacing.xs, marginBottom: spacing.xs },
  skeletonCard: { flexDirection: 'row', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, ...hairline },
});
