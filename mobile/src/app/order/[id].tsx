import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ProductImage } from '@/components/ProductImage';
import { Button, Card, Chip, Divider, ErrorView, Ionicons, LoadingView, Row, type IconName } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, formatTime, friendlyDayTime, rupee, slotLabel, weight } from '@/lib/format';
import { queryClient, useOrder } from '@/lib/queries';
import { reorder } from '@/lib/reorder';
import type { Order, PaymentPayload } from '@/lib/types';
import { usePendingPayment } from '@/store/ui';

const STATUS_LOOK: Record<string, { fg: string; bg: string; icon: IconName }> = {
  PENDING_PAYMENT: { fg: colors.warning, bg: colors.warningSoft, icon: 'time' },
  PLACED: { fg: colors.ocean, bg: colors.oceanSoft, icon: 'receipt' },
  CONFIRMED: { fg: colors.ocean, bg: colors.oceanSoft, icon: 'storefront' },
  PACKING: { fg: colors.ocean, bg: colors.oceanSoft, icon: 'cut' },
  OUT_FOR_DELIVERY: { fg: colors.primaryDark, bg: colors.primarySoft, icon: 'bicycle' },
  DELIVERED: { fg: colors.success, bg: colors.successSoft, icon: 'checkmark-circle' },
  CANCELLED: { fg: colors.textMuted, bg: colors.surfaceMuted, icon: 'close-circle' },
};

function paymentText(o: Order) {
  const s = o.paymentStatus;
  if (o.status === 'CANCELLED') {
    if (s === 'REFUNDED') return 'Order cancelled · payment refunded';
    return o.walletUsed > 0 ? 'Order cancelled · wallet amount returned' : 'Order cancelled · nothing to pay';
  }
  if (s === 'REFUNDED') return 'Payment refunded';
  if (o.paymentMethod === 'COD') return s === 'PAID' ? 'Paid on delivery' : 'Pay on delivery · cash or UPI';
  if (o.paymentMethod === 'WALLET') return 'Paid from wallet';
  return s === 'PAID' ? 'Paid online' : s === 'FAILED' ? 'Online payment failed' : 'Online payment pending';
}

const CANCEL_REASONS = ['Ordered by mistake', 'Want to change items', 'Delivery time too late', 'Found a better price', 'Other'];

export default function OrderScreen() {
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>();
  const { data: order, isLoading, error, refetch, isRefetching } = useOrder(id);

  if (isLoading) return <LoadingView />;
  if (error || !order) return <ErrorView message={errorMessage(error)} error={error} onRetry={refetch} />;

  const refresh = () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: ['orders'] });
    void queryClient.invalidateQueries({ queryKey: ['wallet'] });
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refresh} tintColor={colors.primary} />}>
      {placed === '1' && order.status !== 'PENDING_PAYMENT' && order.status !== 'CANCELLED' && (
        <View style={styles.success}>
          <Text style={{ fontSize: 34 }}>🎉</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.successTitle}>Order placed successfully!</Text>
            <Text style={styles.successSub}>We&apos;ll clean & cut your order fresh, just before packing.</Text>
          </View>
        </View>
      )}

      <StatusCard order={order} onChanged={refresh} />

      {order.status !== 'CANCELLED' && order.status !== 'PENDING_PAYMENT' && (
        <Card>
          <Text style={[font.h3, { marginBottom: spacing.md }]}>Order status</Text>
          {order.timeline.map((step, i) => (
            <View key={step.status} style={styles.step}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.stepDot, step.done && styles.stepDotDone, step.current && styles.stepDotCurrent]}>
                  {step.done && <Ionicons name="checkmark" size={12} color="#fff" />}
                </View>
                {i < order.timeline.length - 1 && <View style={[styles.stepLine, step.done && order.timeline[i + 1].done && styles.stepLineDone]} />}
              </View>
              <View style={{ flex: 1, paddingBottom: i < order.timeline.length - 1 ? 18 : 0 }}>
                <Text style={[styles.stepTitle, !step.done && { color: colors.textFaint }]}>{step.title}</Text>
                {step.at ? <Text style={font.tiny}>{formatDateTime(step.at)}</Text> : null}
              </View>
            </View>
          ))}
          {order.deliveryPartner && order.status === 'OUT_FOR_DELIVERY' && (
            <Pressable style={styles.partner} onPress={() => Linking.openURL(`tel:+91${order.deliveryPartner!.phone}`)}>
              <Ionicons name="bicycle" size={22} color={colors.primary} />
              <Text style={{ flex: 1, fontWeight: '700' }}>{order.deliveryPartner.name ?? 'Delivery partner'} is on the way</Text>
              <Ionicons name="call" size={20} color={colors.primary} />
            </Pressable>
          )}
        </Card>
      )}

      {order.weightRefund > 0 && (
        <View style={styles.refund}>
          <Ionicons name="scale" size={22} color={colors.success} />
          <Text style={styles.refundText}>
            Fair weight refund of <Text style={{ fontWeight: '700' }}>{rupee(order.weightRefund)}</Text>{' '}
            {order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID' ? 'has been reduced from your bill.' : 'has been added to your wallet.'}
          </Text>
        </View>
      )}

      {order.canReview && <RateOrder orderId={order.id} onDone={refresh} />}
      {order.review && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={font.h3}>Your rating</Text>
          <Text style={{ color: colors.star, fontSize: 20 }}>{'★'.repeat(order.review.rating)}{'☆'.repeat(5 - order.review.rating)}</Text>
        </Card>
      )}

      <Card>
        <Text style={[font.h3, { marginBottom: spacing.md }]}>
          {order.items.length} item{order.items.length > 1 ? 's' : ''}
        </Text>
        {order.items.map((item) => {
          const ordered = item.grossWeightG * item.quantity;
          return (
            <View key={item.id} style={styles.item}>
              <ProductImage uri={item.imageUrl} kind={item.variant?.product.kind ?? 'FISH'} slug={item.variant?.product.slug} style={styles.thumb} emojiSize={28} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.itemName} numberOfLines={2}>
                  {item.productName}
                </Text>
                <Text style={font.small}>
                  {item.variantLabel}
                  {item.cutOptionName ? ` · ${item.cutOptionName}` : ''} · Qty {item.quantity}
                </Text>
                {item.actualWeightG !== null && (
                  <View style={styles.weighed}>
                    <Ionicons name="scale-outline" size={13} color={item.actualWeightG < ordered ? colors.warning : colors.success} />
                    <Text style={[styles.weighedText, { color: item.actualWeightG < ordered ? colors.warning : colors.success }]}>
                      Packed {weight(item.actualWeightG)} · ordered {weight(ordered)}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={styles.itemPrice}>{rupee(item.lineTotal)}</Text>
            </View>
          );
        })}
        <Divider />
        <Row label="Item total (MRP)" value={rupee(order.itemsMrpTotal)} muted />
        {order.itemsMrpTotal > order.itemsTotal && (
          <Row label="Product discount" value={`− ${rupee(order.itemsMrpTotal - order.itemsTotal)}`} valueStyle={{ color: colors.success }} />
        )}
        {order.couponDiscount > 0 && (
          <Row label={`Coupon (${order.couponCode})`} value={`− ${rupee(order.couponDiscount)}`} valueStyle={{ color: colors.success }} />
        )}
        <Row label="Delivery fee" value={order.deliveryFee ? rupee(order.deliveryFee) : 'FREE'} />
        {order.walletUsed > 0 && <Row label="Paid from wallet" value={`− ${rupee(order.walletUsed)}`} valueStyle={{ color: colors.success }} />}
        <Divider style={{ marginVertical: 6 }} />
        <Row
          label={
            order.status === 'CANCELLED'
              ? 'Order total'
              : order.paymentStatus === 'PAID'
                ? 'Total paid'
                : order.paymentMethod === 'COD'
                  ? 'To pay on delivery'
                  : 'To pay'
          }
          value={rupee(order.payable)}
          bold
        />
        <View style={styles.payLine}>
          <Ionicons
            name={
              order.status === 'CANCELLED'
                ? 'close-circle-outline'
                : order.paymentStatus === 'PAID'
                  ? 'checkmark-circle'
                  : order.paymentStatus === 'FAILED'
                    ? 'alert-circle'
                    : 'card-outline'
            }
            size={15}
            color={
              order.status === 'CANCELLED'
                ? colors.textMuted
                : order.paymentStatus === 'PAID'
                  ? colors.success
                  : order.paymentStatus === 'FAILED'
                    ? colors.danger
                    : colors.textMuted
            }
          />
          <Text style={font.small}>{paymentText(order)}</Text>
        </View>
      </Card>

      <Card style={{ gap: spacing.md }}>
        <Text style={font.h3}>Delivery details</Text>
        <DetailRow icon="person-outline">
          {order.addressSnapshot.name} · +91 {order.addressSnapshot.phone}
        </DetailRow>
        <DetailRow icon="location-outline">
          {[order.addressSnapshot.line1, order.addressSnapshot.line2, order.addressSnapshot.landmark, order.addressSnapshot.city, order.addressSnapshot.pincode]
            .filter(Boolean)
            .join(', ')}
        </DetailRow>
        {order.instructions ? <DetailRow icon="chatbox-ellipses-outline">{order.instructions}</DetailRow> : null}
        <DetailRow icon="receipt-outline">
          Order #{order.orderNumber} · placed {formatDateTime(order.createdAt)}
        </DetailRow>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Button title="Reorder" icon="repeat" variant="outline" style={{ flex: 1 }} onPress={() => reorder(order.id)} />
        <Button title="Call store" icon="call-outline" variant="light" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${order.store.phone}`)} />
      </View>
    </ScrollView>
  );
}

function DetailRow({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color={colors.textMuted} style={{ marginTop: 1 }} />
      <Text style={styles.detailText}>{children}</Text>
    </View>
  );
}

function StatusCard({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const setPending = usePendingPayment((s) => s.setPending);
  const [busy, setBusy] = useState(false);
  const look = STATUS_LOOK[order.status] ?? STATUS_LOOK.PLACED;

  const eta =
    order.status === 'DELIVERED' && order.deliveredAt
      ? `Delivered ${friendlyDayTime(order.deliveredAt)}`
      : order.status === 'CANCELLED'
        ? order.cancelReason ?? 'Cancelled'
        : order.deliveryType === 'EXPRESS'
          ? `Arriving by ${formatTime(order.expectedBy)}`
          : order.slotDate && order.slotStart && order.slotEnd
            ? `Delivery slot: ${slotLabel(order.slotDate, order.slotStart, order.slotEnd)}`
            : `Arriving by ${friendlyDayTime(order.expectedBy)}`;

  async function retryPayment() {
    setBusy(true);
    try {
      const res = await api<{ payment: PaymentPayload }>(`/orders/${order.id}/pay`, { method: 'POST' });
      setPending({ orderId: order.id, orderNumber: order.orderNumber, payment: res.payment });
      router.push('/payment');
    } catch (e) {
      Alert.alert('Could not start payment', errorMessage(e));
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    Alert.alert('Cancel this order?', 'Any amount paid will be refunded instantly to your Meat Marine wallet.', [
      { text: 'Keep order', style: 'cancel' },
      ...CANCEL_REASONS.slice(0, 3).map((reason) => ({
        text: reason,
        style: 'destructive' as const,
        onPress: async () => {
          try {
            await api(`/orders/${order.id}/cancel`, { method: 'POST', body: { reason } });
            onChanged();
          } catch (e) {
            Alert.alert('Could not cancel', errorMessage(e));
          }
        },
      })),
    ]);
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={[styles.statusIcon, { backgroundColor: look.bg }]}>
          <Ionicons name={look.icon} size={26} color={look.fg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.statusTitle, { color: look.fg }]}>{order.statusLabel}</Text>
          <Text style={styles.eta}>{eta}</Text>
        </View>
      </View>
      {order.status === 'PENDING_PAYMENT' && (
        <>
          <Text style={[font.small, { color: colors.warning }]}>Complete payment within 15 minutes to confirm your order.</Text>
          <Button title={`Pay ${rupee(order.payable)}`} loading={busy} onPress={retryPayment} />
        </>
      )}
      {order.canCancel && (
        <Pressable onPress={cancel} style={styles.cancel} accessibilityRole="button">
          <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
          <Text style={styles.cancelText}>Cancel order</Text>
        </Pressable>
      )}
    </Card>
  );
}

const RATING_TAGS = ['Super fresh', 'Well cleaned', 'Correct weight', 'On time', 'Good packing'];

function RateOrder({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await api(`/orders/${orderId}/review`, { method: 'POST', body: { rating, tags, comment: comment.trim() || undefined } });
      onDone();
    } catch (e) {
      Alert.alert('Could not submit', errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: spacing.md }}>
      <Text style={font.h3}>How was your order?</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setRating(n)} hitSlop={4}>
            <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={36} color={colors.star} />
          </Pressable>
        ))}
      </View>
      {rating > 0 && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {RATING_TAGS.map((t) => (
              <Chip key={t} label={t} selected={tags.includes(t)} onPress={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])} />
            ))}
          </View>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Tell us more (optional)"
            placeholderTextColor={colors.textFaint}
            multiline
            style={styles.comment}
          />
          <Button title="Submit rating" loading={busy} onPress={submit} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  success: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: spacing.lg },
  successTitle: { fontSize: 16, fontWeight: '700', color: colors.success },
  successSub: { fontSize: 13.5, color: colors.text, marginTop: 2, lineHeight: 19 },
  statusIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontSize: 20, fontWeight: '700' },
  eta: { fontSize: 15, color: colors.text, marginTop: 2 },
  cancel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.dangerSoft, backgroundColor: colors.surface },
  cancelText: { color: colors.danger, fontWeight: '700', fontSize: 15 },
  detailRow: { flexDirection: 'row', gap: 10 },
  detailText: { flex: 1, fontSize: 14.5, color: colors.text, lineHeight: 20 },
  payLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  weighed: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  weighedText: { fontSize: 12.5, fontWeight: '700' },
  step: { flexDirection: 'row', gap: 12 },
  stepDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  stepDotDone: { backgroundColor: colors.success, borderColor: colors.success },
  stepDotCurrent: { borderColor: colors.success, transform: [{ scale: 1.15 }] },
  stepLine: { width: 2, flex: 1, backgroundColor: colors.border, marginVertical: 2 },
  stepLineDone: { backgroundColor: colors.success },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  partner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.md },
  refund: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSoft, padding: spacing.md, borderRadius: radius.md },
  refundText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: spacing.md },
  thumb: { width: 60, height: 60, borderRadius: 12, overflow: 'hidden' },
  itemName: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemPrice: { fontSize: 15, fontWeight: '700', color: colors.text },
  comment: { minHeight: 80, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, padding: 12, fontSize: 15, textAlignVertical: 'top', color: colors.text },
});
