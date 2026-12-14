import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ProductRowCard } from '@/components/ProductCard';
import { Chip, EmptyState, ErrorView, Ionicons, tap } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { productPhoto } from '@/lib/photos';
import { useSearch } from '@/lib/queries';
import { useUi } from '@/store/ui';

/** Popular searches, each shown with a photo of what it finds. */
const POPULAR = [
  { term: 'Vanjaram', slug: 'seer-fish-vanjaram' },
  { term: 'Prawns', slug: 'tiger-prawns-large' },
  { term: 'Nethili', slug: 'anchovy-nethili' },
  { term: 'Sankara', slug: 'red-snapper-sankara' },
  { term: 'Chicken', slug: 'chicken-curry-cut-skinless' },
  { term: 'Mutton', slug: 'mutton-curry-cut' },
  { term: 'Nandu', slug: 'mud-crab-nandu' },
  { term: 'Nattu Kozhi', slug: 'country-chicken-nattu-kozhi' },
  { term: 'Karuvadu', slug: 'nethili-karuvadu' },
];

export default function SearchScreen() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const recent = useUi((s) => s.recentSearches);
  const addRecent = useUi((s) => s.addRecentSearch);
  const clearRecent = useUi((s) => s.clearRecentSearches);

  // debounce typing
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const { data, isFetching, error, refetch } = useSearch(query);
  const searching = query.length >= 2;

  useEffect(() => {
    if (searching && data?.products.length) addRecent(query);
  }, [searching, data, query, addRecent]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={styles.bar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.inputWrap}>
          <Ionicons name="search" size={19} color={colors.textMuted} />
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            placeholder="Try Vanjaram, prawns, chicken…"
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            returnKeyType="search"
            autoCorrect={false}
          />
          {isFetching ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : text ? (
            <Pressable onPress={() => setText('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={19} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {searching && error && !isFetching ? (
        // a failed search is not "no matches"
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />
        </View>
      ) : searching ? (
        <FlatList
          data={data?.products ?? []}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: CART_BAR_SPACE + 40 }}
          renderItem={({ item }) => <ProductRowCard product={item} />}
          ListHeaderComponent={
            data ? (
              <Text style={styles.resultCount}>
                {data.products.length} result{data.products.length === 1 ? '' : 's'} for <Text style={{ color: colors.text, fontWeight: '700' }}>&quot;{query}&quot;</Text>
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            !isFetching ? (
              <EmptyState icon="search-outline" tone="neutral" title="No matches" message={`We couldn't find "${query}". Try a local name like "Vanjaram" or "Eral".`} />
            ) : undefined
          }
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: spacing.lg, gap: spacing.xxl, paddingBottom: CART_BAR_SPACE + 40 }}>
          {recent.length > 0 && (
            <View>
              <View style={styles.headRow}>
                <Text style={styles.heading}>Recent searches</Text>
                <Pressable onPress={clearRecent} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.clear}>Clear</Text>
                </Pressable>
              </View>
              <View style={styles.chips}>
                {recent.map((r) => (
                  <Chip key={r} label={r} icon="time-outline" onPress={() => setText(r)} />
                ))}
              </View>
            </View>
          )}
          <View>
            <Text style={styles.heading}>Popular searches</Text>
            <Text style={styles.hint}>Search in English or Tamil names</Text>
            <View style={styles.grid}>
              {POPULAR.map((p) => {
                const photo = productPhoto(p.slug);
                return (
                  <Pressable
                    key={p.term}
                    style={({ pressed }) => [styles.popular, pressed && { opacity: 0.8 }]}
                    onPress={() => {
                      tap();
                      setText(p.term);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Search ${p.term}`}>
                    <View style={styles.popularRing}>
                      {photo ? <Image source={photo} style={styles.popularImage} contentFit="cover" /> : <View style={styles.popularImage} />}
                    </View>
                    <Text style={styles.popularText} numberOfLines={1}>
                      {p.term}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>
      )}
      <CartBar inset />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  back: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, fontSize: 16, color: colors.text },
  resultCount: { fontSize: 13.5, color: colors.textMuted, marginBottom: 2 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { fontSize: 17, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
  clear: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.lg, marginTop: spacing.lg },
  popular: { width: '33.33%', alignItems: 'center' },
  popularRing: { padding: 3, borderRadius: 40, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  popularImage: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.surfaceMuted },
  popularText: { fontSize: 13.5, color: colors.text, fontWeight: '600', marginTop: 7 },
});
