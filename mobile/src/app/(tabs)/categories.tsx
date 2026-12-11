import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ErrorView, Ionicons, Skeleton } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { useCategories } from '@/lib/queries';

export default function CategoriesScreen() {
  const { data, isLoading, error, refetch } = useCategories();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={font.h1}>Categories</Text>
          <Text style={font.small}>Fresh every morning · cleaned your way</Text>
        </View>
        <Pressable onPress={() => router.push('/search')} hitSlop={10} style={styles.searchBtn} accessibilityLabel="Search">
          <Ionicons name="search" size={22} color={colors.text} />
        </Pressable>
      </View>
      {isLoading ? (
        <View style={styles.skeleton}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} width="48%" height={150} radius={radius.lg} />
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
          contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md, paddingBottom: CART_BAR_SPACE + spacing.xl }}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.tile, { backgroundColor: item.color ?? colors.surface }, pressed && { opacity: 0.85 }]}
              onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: item.slug } })}
              accessibilityRole="button"
              accessibilityLabel={item.name}>
              <Text style={styles.name}>{item.name}</Text>
              {item.localName ? <Text style={styles.local}>{item.localName}</Text> : null}
              <View style={styles.art}>
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.image} contentFit="cover" />
                ) : (
                  <Text style={styles.emoji}>{item.emoji ?? '🐟'}</Text>
                )}
              </View>
              <View style={styles.arrow}>
                <Ionicons name="arrow-forward" size={16} color={colors.text} />
              </View>
            </Pressable>
          )}
        />
      )}
      <CartBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md },
  searchBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.lg, justifyContent: 'space-between' },
  tile: { flex: 1, borderRadius: radius.lg, padding: spacing.lg, height: 156, overflow: 'hidden' },
  name: { fontSize: 17, fontWeight: '800', color: colors.text, maxWidth: '85%' },
  local: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  art: { position: 'absolute', right: 10, bottom: 8 },
  image: { width: 78, height: 78, borderRadius: 16 },
  emoji: { fontSize: 62 },
  arrow: { position: 'absolute', left: spacing.lg, bottom: spacing.lg, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.8)', alignItems: 'center', justifyContent: 'center' },
});
