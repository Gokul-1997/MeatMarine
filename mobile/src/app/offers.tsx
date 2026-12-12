import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Badge, Button, EmptyState, Ionicons, LoadingView } from '@/components/ui';
import { colors, font, hairline, radius, spacing } from '@/constants/theme';
import { formatDate, rupee } from '@/lib/format';
import { useCoupons } from '@/lib/queries';
import { useCart } from '@/store/cart';

export default function OffersScreen() {
  const { data, isLoading } = useCoupons();
  const applied = useCart((s) => (s.couponMode === 'manual' ? s.couponCode : null));
  const hasItems = useCart((s) => s.items.length > 0);

  if (isLoading) return <LoadingView />;
  return (
    <FlatList
      data={data?.coupons ?? []}
      keyExtractor={(c) => c.code}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }}
      ListHeaderComponent={
        <View style={styles.tip}>
          <Ionicons name="sparkles" size={18} color={colors.ocean} />
          <Text style={styles.tipText}>We apply the best offer in your cart automatically. You can also pick one below.</Text>
        </View>
      }
      ListEmptyComponent={<EmptyState emoji="🏷️" title="No offers right now" message="Check back soon for fresh deals!" />}
      renderItem={({ item }) => {
        const isApplied = applied === item.code;
        return (
          <View style={[styles.card, isApplied && styles.cardApplied]}>
            <View style={styles.stub}>
              <Text style={styles.stubValue} adjustsFontSizeToFit numberOfLines={1}>
                {item.discountType === 'PERCENT' ? `${item.discountValue}%` : rupee(item.discountValue ?? 0)}
              </Text>
              <Text style={styles.stubOff}>OFF</Text>
            </View>
            <View style={styles.body}>
              <View style={styles.codeRow}>
                <Text style={styles.code}>{item.code}</Text>
                {item.firstOrderOnly && <Badge label="First order" tone="blue" />}
              </View>
              <Text style={styles.title}>{item.title}</Text>
              {item.description ? <Text style={styles.desc}>{item.description}</Text> : null}
              <Text style={font.tiny}>
                {item.minOrderValue ? `Min order ${rupee(item.minOrderValue)}` : 'No minimum order'}
                {item.maxDiscount ? ` · Max ${rupee(item.maxDiscount)}` : ''}
                {item.validTo ? ` · Till ${formatDate(item.validTo)}` : ''}
              </Text>
              {isApplied ? (
                <View style={styles.applied}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                  <Text style={styles.appliedText}>Applied to your cart</Text>
                </View>
              ) : (
                <Button
                  title={hasItems ? 'Apply' : 'Save for my cart'}
                  size="sm"
                  variant="outline"
                  style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 20 }}
                  onPress={() => {
                    useCart.getState().applyCoupon(item.code);
                    if (hasItems) router.navigate('/cart');
                  }}
                />
              )}
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  tip: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.oceanSoft, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.xs },
  tipText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 19 },
  card: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...hairline },
  cardApplied: { borderColor: colors.success, borderWidth: 1.5 },
  stub: { width: 84, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  stubValue: { color: '#fff', fontWeight: '900', fontSize: 22 },
  stubOff: { color: '#FFE0DE', fontWeight: '700', fontSize: 13, letterSpacing: 1.5, marginTop: 2 },
  body: { flex: 1, padding: spacing.lg, gap: 4 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  code: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.primaryDark,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  desc: { fontSize: 14, color: colors.textMuted, lineHeight: 19 },
  applied: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  appliedText: { color: colors.success, fontWeight: '700', fontSize: 14 },
});
