import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Badge, Button, EmptyState, ErrorView, Ionicons, LoadingView } from '@/components/ui';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { formatDate, rupee } from '@/lib/format';
import { useCoupons, useQuote } from '@/lib/queries';
import { useCart } from '@/store/cart';

export default function OffersScreen() {
  const { data, isLoading, error, refetch } = useCoupons();
  const applied = useCart((s) => (s.couponMode === 'manual' ? s.couponCode : null));
  const hasItems = useCart((s) => s.items.length > 0);
  // the cart's price check says whether the chosen code really works for this cart
  const quote = useQuote();

  if (isLoading) return <LoadingView />;
  if (!data) return <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />;
  return (
    <FlatList
      data={data.coupons}
      keyExtractor={(c) => c.code}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }}
      ListHeaderComponent={
        <View style={styles.tip}>
          <Ionicons name="sparkles" size={18} color={colors.ocean} />
          <Text style={styles.tipText}>We apply the best offer in your cart automatically. You can also pick one below.</Text>
        </View>
      }
      ListEmptyComponent={<EmptyState icon="pricetags-outline" tone="neutral" title="No offers right now" message="Check back soon for fresh deals!" />}
      renderItem={({ item }) => {
        const isApplied = applied === item.code;
        const notValidHere = isApplied && quote.data?.coupon?.code === item.code && !quote.data.coupon.valid ? quote.data.coupon.message : null;
        const appliedOk = isApplied && !notValidHere;
        const value = item.discountType === 'PERCENT' ? `${item.discountValue}%` : rupee(item.discountValue ?? 0);
        const terms = [
          item.minOrderValue ? `Min order ${rupee(item.minOrderValue)}` : 'No minimum order',
          item.maxDiscount ? `Max ${rupee(item.maxDiscount)}` : null,
          item.validTo ? `Till ${formatDate(item.validTo)}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <View style={[styles.card, appliedOk && styles.cardApplied, notValidHere ? styles.cardWarn : null]} accessible accessibilityLabel={`${item.title}. Code ${item.code}. ${terms}`}>
            <View style={[styles.stub, appliedOk && { backgroundColor: colors.successSoft }]}>
              <Text style={[styles.stubValue, appliedOk && { color: colors.success }]} adjustsFontSizeToFit numberOfLines={1}>
                {value}
              </Text>
              <Text style={[styles.stubOff, appliedOk && { color: colors.success }]}>OFF</Text>
            </View>
            {/* perforation between the stub and the ticket */}
            <View style={styles.perforation}>
              {Array.from({ length: 12 }).map((_, i) => (
                <View key={i} style={styles.dash} />
              ))}
            </View>
            <View style={styles.body}>
              {item.firstOrderOnly && <Badge label="First order only" tone="blue" style={{ marginBottom: 2 }} />}
              <Text style={styles.title}>{item.title}</Text>
              {item.description ? <Text style={styles.desc}>{item.description}</Text> : null}
              <Text style={styles.terms}>{terms}</Text>
              <View style={styles.footer}>
                <View style={styles.codeChip}>
                  <Text style={styles.code}>{item.code}</Text>
                </View>
                <View style={{ flex: 1 }} />
                {appliedOk ? (
                  <View style={styles.applied}>
                    <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                    <Text style={styles.appliedText}>Applied</Text>
                  </View>
                ) : (
                  <Button
                    title={hasItems ? 'Apply' : 'Save'}
                    size="sm"
                    variant="outline"
                    style={{ paddingHorizontal: 18 }}
                    onPress={() => {
                      useCart.getState().applyCoupon(item.code);
                      if (hasItems) router.navigate('/cart');
                    }}
                  />
                )}
              </View>
              {notValidHere ? (
                <View style={styles.warn}>
                  <Ionicons name="alert-circle" size={16} color={colors.warning} />
                  <Text style={styles.warnText}>{notValidHere}</Text>
                </View>
              ) : null}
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
  cardWarn: { borderColor: '#EFC27A', borderWidth: 1.5 },
  stub: { width: 86, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  stubValue: { color: colors.primary, fontWeight: '700', fontSize: 24, letterSpacing: -0.5 },
  stubOff: { color: colors.primaryDark, fontWeight: '700', fontSize: 12.5, letterSpacing: 2, marginTop: 2 },
  perforation: { width: 2, justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: 6 },
  dash: { width: 1.5, height: 6, borderRadius: 1, backgroundColor: colors.borderStrong },
  body: { flex: 1, padding: spacing.lg, paddingLeft: spacing.md, gap: 4 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  desc: { fontSize: 14, color: colors.textMuted, lineHeight: 19 },
  terms: { fontSize: 12.5, color: colors.textFaint, marginTop: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  codeChip: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: colors.primaryTint, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  code: { fontSize: 13, fontWeight: '700', color: colors.primaryDark, letterSpacing: 0.6 },
  applied: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38 },
  appliedText: { color: colors.success, fontWeight: '700', fontSize: 14 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  warnText: { flex: 1, color: colors.warning, fontSize: 13, fontWeight: '600' },
});
