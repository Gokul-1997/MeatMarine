import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProductImage } from '@/components/ProductImage';
import { ScreenHeader } from '@/components/ScreenHeader';
import { EmptyState, ErrorView, Ionicons, Skeleton, type IconName } from '@/components/ui';
import { colors, font, hairline, radius, softShadow, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { formatDateTime, friendlyDayTime, rupee } from '@/lib/format';
import { useOrders, useRefetchOnFocus } from '@/lib/queries';
import { reorder } from '@/lib/reorder';
import type { OrderListItem } from '@/lib/types';
import { useIsLoggedIn } from '@/store/auth';

const ACTIVE = ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'OUT_FOR_DELIVERY'];
const TONE: Record<string, { bg: string; fg: string; icon: IconName }> = {
  PENDING_PAYMENT: { bg: colors.warningSoft, fg: colors.warning, icon: 'time' },
  OUT_FOR_DELIVERY: { bg: colors.primarySoft, fg: colors.primaryDark, icon: 'bicycle' },
  DELIVERED: { bg: colors.successSoft, fg: colors.success, icon: 'checkmark-circle' },
  CANCELLED: { bg: colors.surfaceMuted, fg: colors.textMuted, icon: 'close-circle' },
};
const DEFAULT_TONE = { bg: colors.oceanSoft, fg: colors.ocean, icon: 'cube' as IconName };

export default function OrdersScreen() {
  const loggedIn = useIsLoggedIn();
  const orders = useOrders();
  const { data, isLoading, error, refetch, isRefetching } = orders;
  useRefetchOnFocus(orders);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader title="My orders" subtitle="Track, reorder and rate your orders" />
      <View style={{ flex: 1, backgroundColor: colors.background }}>
      {!loggedIn ? (
        <EmptyState icon="receipt-outline" title="Login to see your orders" message="Track live orders, reorder favourites and rate your deliveries." action="Login" onAction={() => router.push('/login')} />
      ) : isLoading ? (
        <View style={styles.list}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.card, { gap: 12 }]}>
              <Skeleton width={110} height={26} radius={13} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Skeleton width={52} height={52} radius={12} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Skeleton height={16} />
                  <Skeleton width="60%" height={13} />
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : error ? (
        <ErrorView message={errorMessage(error)} error={error} onRetry={refetch} />
      ) : (
        <FlatList
          data={data?.orders ?? []}
          keyExtractor={(o) => o.id}
          contentContainerStyle={[styles.list, { flexGrow: 1 }]}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.primary} />}
          renderItem={({ item }) => <OrderRow order={item} />}
          ListEmptyComponent={
            <EmptyState icon="bag-handle-outline" title="No orders yet" message="Your first fresh catch is just a few taps away." action="Start shopping" onAction={() => router.navigate('/(tabs)')} />
          }
        />
      )}
      </View>
    </SafeAreaView>
  );
}

function OrderRow({ order }: { order: OrderListItem }) {
  const active = ACTIVE.includes(order.status);
  const tone = TONE[order.status] ?? DEFAULT_TONE;
  const thumbs = order.thumbs ?? [];
  const canReorder = order.status === 'DELIVERED' || order.status === 'CANCELLED';
  const open = () => router.push({ pathname: '/order/[id]', params: { id: order.id } });

  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [styles.card, active && styles.activeCard, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
      accessibilityLabel={`${order.statusLabel}. ${order.itemsPreview}. ${rupee(order.total)}`}>
      <View style={styles.top}>
        <View style={[styles.pill, { backgroundColor: tone.bg }]}>
          <Ionicons name={tone.icon} size={14} color={tone.fg} />
          <Text style={[styles.pillText, { color: tone.fg }]}>{order.statusLabel}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
      </View>

      <View style={styles.middle}>
        {thumbs.length > 0 && (
          <View style={styles.thumbs}>
            {thumbs.slice(0, 2).map((t, i) => (
              <ProductImage key={`${t.slug}-${i}`} uri={t.imageUrl} kind={t.kind} slug={t.slug} style={styles.thumb} emojiSize={24} />
            ))}
            {order.thumbs && order.thumbs.length > 2 && (
              <View style={[styles.thumb, styles.more]}>
                <Text style={styles.moreText}>+{order.thumbs.length - 2}</Text>
              </View>
            )}
          </View>
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.items} numberOfLines={2}>
            {order.itemsPreview}
          </Text>
          <Text style={font.small}>
            {active
              ? `Arriving ${friendlyDayTime(order.expectedBy)}`
              : order.deliveredAt
                ? `Delivered ${formatDateTime(order.deliveredAt)}`
                : `Ordered ${formatDateTime(order.createdAt)}`}
          </Text>
        </View>
      </View>

      <View style={styles.bottom}>
        <View style={{ flex: 1 }}>
          <Text style={styles.total}>{rupee(order.total)}</Text>
          <Text style={font.tiny}>
            {order.itemCount} item{order.itemCount === 1 ? '' : 's'} · #{order.orderNumber}
          </Text>
        </View>
        {active && (
          <Pressable onPress={open} style={[styles.action, styles.actionFilled]} hitSlop={6} accessibilityRole="button" accessibilityLabel="Track order">
            <Ionicons name="navigate" size={15} color="#fff" />
            <Text style={[styles.actionText, { color: '#fff' }]}>Track</Text>
          </Pressable>
        )}
        {order.status === 'DELIVERED' && !order.rating && (
          <Pressable onPress={open} style={[styles.action, styles.actionLight]} hitSlop={6} accessibilityRole="button" accessibilityLabel="Rate order">
            <Ionicons name="star" size={15} color={colors.star} />
            <Text style={[styles.actionText, { color: colors.text }]}>Rate</Text>
          </Pressable>
        )}
        {canReorder && (
          <Pressable onPress={() => reorder(order.id)} style={styles.action} hitSlop={6} accessibilityRole="button" accessibilityLabel="Reorder">
            <Ionicons name="repeat" size={15} color={colors.primary} />
            <Text style={styles.actionText}>Reorder</Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...softShadow },
  activeCard: { borderWidth: 1.5, borderColor: '#F5B7B4' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  pillText: { fontSize: 13, fontWeight: '700' },
  middle: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  thumbs: { flexDirection: 'row', gap: 6 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden' },
  more: { backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center', ...hairline },
  moreText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  items: { fontSize: 15.5, fontWeight: '700', color: colors.text, lineHeight: 21 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  total: { fontSize: 17, fontWeight: '700', color: colors.text },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: 12, height: 38 },
  actionFilled: { backgroundColor: colors.primary },
  actionLight: { borderColor: colors.borderStrong },
  actionText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
