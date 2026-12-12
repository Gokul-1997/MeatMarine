import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ErrorView, Ionicons, Skeleton } from '@/components/ui';
import { colors, radius, softShadow, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { categoryPhoto } from '@/lib/photos';
import { useCategories } from '@/lib/queries';
import type { Category } from '@/lib/types';

export default function CategoriesScreen() {
  const { data, isLoading, error, refetch } = useCategories();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Categories</Text>
          <Text style={styles.subtitle}>Fresh every morning · cleaned your way</Text>
        </View>
        <Pressable onPress={() => router.push('/search')} hitSlop={10} style={styles.searchBtn} accessibilityRole="button" accessibilityLabel="Search">
          <Ionicons name="search" size={21} color={colors.text} />
        </Pressable>
      </View>
      {isLoading ? (
        <View style={styles.skeleton}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={{ width: '47.5%', gap: 8 }}>
              <Skeleton height={128} radius={radius.lg} />
              <Skeleton width="60%" height={14} />
            </View>
          ))}
        </View>
      ) : error ? (
        <ErrorView message={errorMessage(error)} onRetry={refetch} />
      ) : (
        <FlatList
          data={data?.categories ?? []}
          keyExtractor={(c) => c.id}
          numColumns={2}
          columnWrapperStyle={{ gap: spacing.md }}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg, paddingBottom: CART_BAR_SPACE + spacing.xl }}
          renderItem={({ item }) => <CategoryTile category={item} />}
        />
      )}
      <CartBar />
    </SafeAreaView>
  );
}

function CategoryTile({ category }: { category: Category }) {
  const photo = category.imageUrl ? { uri: category.imageUrl } : categoryPhoto(category.slug);
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.88 }]}
      onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: category.slug } })}
      accessibilityRole="button"
      accessibilityLabel={category.name}>
      <View style={[styles.photo, { backgroundColor: category.color ?? colors.surfaceMuted }]}>
        {photo ? (
          <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" transition={category.imageUrl ? 150 : 0} />
        ) : (
          <Text style={styles.emoji}>{category.emoji ?? '🐟'}</Text>
        )}
      </View>
      <View style={styles.body}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            {category.name}
          </Text>
          {category.localName ? (
            <Text style={styles.local} numberOfLines={1}>
              {category.localName}
            </Text>
          ) : null}
        </View>
        <View style={styles.arrow}>
          <Ionicons name="chevron-forward" size={15} color={colors.primary} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md },
  title: { fontSize: 26, fontWeight: '700', color: colors.text, letterSpacing: -0.5 },
  subtitle: { fontSize: 13.5, color: colors.textMuted, marginTop: 2 },
  searchBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.lg, padding: spacing.lg, paddingTop: spacing.sm, justifyContent: 'space-between' },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, ...softShadow },
  photo: { height: 128, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  emoji: { fontSize: 58 },
  body: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 11 },
  name: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  local: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  arrow: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
});
