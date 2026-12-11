import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { ProductListCard } from '@/components/ProductCard';
import { Chip, EmptyState, Ionicons } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { useSearch } from '@/lib/queries';
import { useUi } from '@/store/ui';

const POPULAR = ['Vanjaram', 'Prawns', 'Nethili', 'Sankara', 'Chicken', 'Mutton', 'Nandu', 'Nattu Kozhi', 'Karuvadu'];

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

  const { data, isFetching } = useSearch(query);
  const searching = query.length >= 2;

  useEffect(() => {
    if (searching && data?.products.length) addRecent(query);
  }, [searching, data, query, addRecent]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.bar}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={26} color={colors.text} />
        </Pressable>
        <View style={styles.inputWrap}>
          <Ionicons name="search" size={20} color={colors.textMuted} />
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
          {isFetching ? <ActivityIndicator size="small" color={colors.primary} /> : text ? (
            <Pressable onPress={() => setText('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {searching ? (
        <FlatList
          data={data?.products ?? []}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: CART_BAR_SPACE + 40 }}
          renderItem={({ item }) => <ProductListCard product={item} />}
          ListHeaderComponent={data ? <Text style={font.small}>{data.products.length} results for &quot;{query}&quot;</Text> : undefined}
          ListEmptyComponent={
            !isFetching ? (
              <EmptyState emoji="🔍" title="No matches" message={`We couldn't find "${query}". Try a local name like "Vanjaram" or "Eral".`} />
            ) : undefined
          }
        />
      ) : (
        <View style={{ padding: spacing.lg, gap: spacing.xl }}>
          {recent.length > 0 && (
            <View>
              <View style={styles.headRow}>
                <Text style={font.h3}>Recent searches</Text>
                <Pressable onPress={clearRecent} hitSlop={8}>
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
            <Text style={[font.h3, { marginBottom: spacing.sm }]}>Popular searches</Text>
            <Text style={[font.small, { marginBottom: spacing.md }]}>You can search in English or Tamil names</Text>
            <View style={styles.chips}>
              {POPULAR.map((p) => (
                <Chip key={p} label={p} icon="trending-up" onPress={() => setText(p)} />
              ))}
            </View>
          </View>
        </View>
      )}
      <CartBar inset />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 48,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  input: { flex: 1, fontSize: 16, color: colors.text },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  clear: { color: colors.primary, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
