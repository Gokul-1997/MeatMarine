import { router, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, EmptyState, ErrorView, Ionicons, LoadingView } from '@/components/ui';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { queryClient, useAddresses } from '@/lib/queries';
import type { Address } from '@/lib/types';
import { useCart } from '@/store/cart';

const labelText = (a: Address) => (a.label === 'OTHER' ? a.name : a.label[0] + a.label.slice(1).toLowerCase());

export default function AddressesScreen() {
  const { select } = useLocalSearchParams<{ select?: string }>();
  const selecting = select === '1';
  const { data, isLoading, error, refetch } = useAddresses();
  const selectedId = useCart((s) => s.addressId);
  const insets = useSafeAreaInsets();

  function remove(a: Address) {
    Alert.alert('Delete address?', `${a.line1}, ${a.city}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/users/addresses/${a.id}`, { method: 'DELETE' });
            await queryClient.invalidateQueries({ queryKey: ['addresses'] });
          } catch (e) {
            Alert.alert('Could not delete address', errorMessage(e));
          }
        },
      },
    ]);
  }

  if (isLoading) return <LoadingView />;
  // "No saved addresses" would be wrong (and invite duplicates) when the list simply failed to load
  if (!data) return <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />;

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={data?.addresses ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
        ListHeaderComponent={selecting && data?.addresses.length ? <Text style={styles.hint}>Tap an address to deliver there</Text> : undefined}
        ListEmptyComponent={<EmptyState icon="home-outline" title="No saved addresses" message="Add an address to get fresh fish & meat delivered." />}
        renderItem={({ item }) => {
          const selected = selecting && item.id === selectedId;
          const line = [item.line1, item.line2, item.landmark, item.city, item.pincode].filter(Boolean).join(', ');
          return (
            <Pressable
              disabled={!selecting}
              style={[styles.card, selected && styles.selected]}
              accessibilityRole={selecting ? 'radio' : undefined}
              accessibilityLabel={selecting ? `Deliver to ${labelText(item)}, ${line}` : undefined}
              accessibilityState={selecting ? { checked: selected } : undefined}
              onPress={() => {
                useCart.getState().set({ addressId: item.id });
                router.back();
              }}>
              <View style={styles.icon}>
                <Ionicons name={item.label === 'HOME' ? 'home' : item.label === 'WORK' ? 'briefcase' : 'location'} size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.title}>{labelText(item)}</Text>
                  {item.isDefault ? <Badge label="Default" tone="green" /> : null}
                </View>
                <Text style={styles.address}>{line}</Text>
                <Text style={styles.person}>
                  {item.name} · +91 {item.phone}
                </Text>
                <View style={styles.actions}>
                  <Pressable
                    onPress={() => router.push({ pathname: '/addresses/edit', params: { id: item.id } })}
                    style={styles.action}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${labelText(item)} address`}>
                    <Ionicons name="create-outline" size={16} color={colors.text} />
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                  <Pressable onPress={() => remove(item)} style={styles.action} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Delete ${labelText(item)} address`}>
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={[styles.actionText, { color: colors.danger }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
              {selecting && <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={24} color={selected ? colors.primary : colors.textFaint} />}
            </Pressable>
          );
        }}
      />
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <Button
          title="Add new address"
          icon="add"
          size="lg"
          onPress={() => router.push({ pathname: '/addresses/edit', params: selecting ? { select: '1' } : {} })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 14, color: colors.textMuted, marginBottom: spacing.xs },
  card: { flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...hairline },
  selected: { borderColor: colors.primary, borderWidth: 1.5, backgroundColor: colors.primaryTint },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  address: { fontSize: 14.5, color: colors.text, lineHeight: 20 },
  person: { fontSize: 13, color: colors.textMuted },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong },
  actionText: { fontSize: 14, fontWeight: '700', color: colors.text },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
