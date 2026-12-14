import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillSummary, DeliveryPicker, FreeDeliveryProgress } from '@/components/Checkout';
import { OutsideAreaNotice } from '@/components/OutsideAreaNotice';
import { ProductImage } from '@/components/ProductImage';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Button, Chip, EmptyState, Ionicons, Stepper, type IconName } from '@/components/ui';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { api, ApiError, errorMessage } from '@/lib/api';
import { rupee, weight } from '@/lib/format';
import { queryClient, useAddressArea, useAddresses, useDeliveryOptions, useQuote } from '@/lib/queries';
import type { Order, PaymentPayload, QuoteLine } from '@/lib/types';
import { useIsLoggedIn } from '@/store/auth';
import { useCart, type CartItem } from '@/store/cart';
import { useLocationStore } from '@/store/location';
import { usePendingPayment } from '@/store/ui';

const INSTRUCTIONS = ['Leave at the door', "Don't ring the bell", 'Call on arrival', 'Avoid calling'];

export default function CartScreen() {
  const loggedIn = useIsLoggedIn();
  const location = useLocationStore((s) => s.location);
  const cart = useCart();
  const quote = useQuote();
  const delivery = useDeliveryOptions();
  const { data: addressData } = useAddresses();
  const setPending = usePendingPayment((s) => s.setPending);
  const [placing, setPlacing] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [showCode, setShowCode] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const billY = useRef(0);

  const q = quote.data;
  const address = addressData?.addresses.find((a) => a.id === cart.addressId) ?? null;
  const area = useAddressArea(loggedIn ? address : null);
  const addressOutside = loggedIn && !!address && area.data?.serviceable === false;
  const canDeliver = location?.deliverable !== false;

  // Pick the default address once addresses load
  useEffect(() => {
    if (!addressData) return;
    const { addressId, set } = useCart.getState();
    if (!addressData.addresses.some((a) => a.id === addressId)) {
      const fallback = addressData.addresses.find((a) => a.isDefault) ?? addressData.addresses[0];
      if ((fallback?.id ?? null) !== addressId) set({ addressId: fallback?.id ?? null });
    }
  }, [addressData, cart.addressId]);

  // Keep the delivery choice valid: fall back from express, auto-pick the earliest open slot
  useEffect(() => {
    const opts = delivery.data;
    if (!opts) return;
    const { deliveryType, slot, set } = useCart.getState();
    if (deliveryType === 'EXPRESS' && !opts.express.available) set({ deliveryType: 'SCHEDULED' });
    const all = opts.days.flatMap((d) => d.slots.map((s) => ({ ...s, dayLabel: d.label })));
    const current = all.find((s) => s.date === slot?.date && s.startTime === slot?.startTime);
    if (!current || !current.available) {
      const first = all.find((s) => s.available);
      if (first) set({ slot: { date: first.date, startTime: first.startTime, label: `${first.dayLabel}, ${first.label}` } });
      else if (slot) set({ slot: null });
    }
  }, [delivery.data, cart.slot, cart.deliveryType]);

  // Tabs stay mounted, so re-check prices, stock and slots each time the cart is opened again
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false; // the first open already fetched them
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['quote'] });
      void queryClient.invalidateQueries({ queryKey: ['slots'] });
    }, []),
  );

  if (cart.items.length === 0) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
        <ScreenHeader title="Cart" subtitle="Fresh fish & meat, cleaned your way" />
        <View style={{ flex: 1, backgroundColor: colors.background }}>
        <EmptyState
          icon="basket-outline"
          title="Your cart is empty"
          message="Fresh fish & meat, cleaned and cut exactly how you like it. Let's fill it up!"
          action="Browse fresh catch"
          onAction={() => router.navigate('/(tabs)')}
        />
        </View>
      </SafeAreaView>
    );
  }

  const lineFor = (item: CartItem): QuoteLine | undefined =>
    q?.lines.find((l) => l.key === item.key) ?? q?.lines.find((l) => l.variantId === item.variantId && l.cutOptionId === item.cutOptionId);
  const hasIssues = q?.lines.some((l) => l.issue) ?? false;
  const itemCount = cart.items.reduce((n, i) => n + i.quantity, 0);

  function fixIssues() {
    if (!q) return;
    const next: CartItem[] = [];
    for (const item of cart.items) {
      const line = lineFor(item);
      if (!line || line.issue === null) next.push(item);
      else if (line.issue === 'INSUFFICIENT_STOCK' && line.available > 0) next.push({ ...item, quantity: Math.min(item.quantity, line.available) });
    }
    cart.replaceItems(next);
  }

  async function placeOrder() {
    if (!loggedIn) return router.push('/login');
    if (!address) return router.push({ pathname: '/addresses/edit', params: { select: '1' } });
    if (addressOutside) return router.push({ pathname: '/addresses', params: { select: '1' } });
    if (!q || !location) return;
    if (!q.canCheckout) return Alert.alert('Please review your cart', q.issues[0]);
    if (cart.deliveryType === 'SCHEDULED' && !cart.slot) return Alert.alert('Choose a delivery slot', 'Please select a delivery slot to continue.');

    setPlacing(true);
    try {
      const res = await api<{ order: Order; payment: PaymentPayload | null }>('/orders', {
        method: 'POST',
        body: {
          storeId: location.storeId,
          addressId: address.id,
          items: cart.items.map((i) => ({ variantId: i.variantId, cutOptionId: i.cutOptionId, quantity: i.quantity })),
          couponCode: q.coupon?.valid ? q.coupon.code : null,
          useWallet: cart.useWallet,
          deliveryType: cart.deliveryType,
          slotDate: cart.deliveryType === 'SCHEDULED' ? cart.slot?.date : null,
          slotStart: cart.deliveryType === 'SCHEDULED' ? cart.slot?.startTime : null,
          paymentMethod: cart.paymentMethod,
          instructions: [...cart.instructions, cart.note.trim()].filter(Boolean).join('. ') || null,
          expectedPayable: q.summary.payable,
        },
      });
      cart.clear();
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['wallet'] });
      void queryClient.invalidateQueries({ queryKey: ['slots'] });
      if (res.payment) {
        setPending({ orderId: res.order.id, orderNumber: res.order.orderNumber, payment: res.payment });
        router.push('/payment');
      } else {
        router.push({ pathname: '/order/[id]', params: { id: res.order.id, placed: '1' } });
      }
    } catch (e) {
      if (e instanceof ApiError && ['PRICE_CHANGED', 'OUT_OF_STOCK', 'CART_INVALID', 'COUPON_INVALID'].includes(e.code)) void quote.refetch();
      if (e instanceof ApiError && e.code === 'SLOT_FULL') void delivery.refetch();
      Alert.alert('Could not place order', errorMessage(e));
    } finally {
      setPlacing(false);
    }
  }

  const payable = q?.summary.payable ?? 0;
  const cta = !loggedIn
    ? 'Login to continue'
    : !address
      ? 'Add delivery address'
      : addressOutside
        ? 'Change address'
        : cart.paymentMethod === 'RAZORPAY' && payable > 0
        ? 'Proceed to pay'
        : 'Place order';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader
        title="Cart"
        subtitle={`${itemCount} item${itemCount > 1 ? 's' : ''}${canDeliver ? ` · delivering to ${location?.title ?? 'you'}` : ''}`}
        busy={quote.isFetching}
      />

      <ScrollView
        ref={scrollRef}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 150 }}>
        {!canDeliver && !(loggedIn && address) && (
          <OutsideAreaNotice
            title={`We don't deliver to ${location?.title ?? 'your location'} yet`}
            message="You can still order for an address inside our delivery area. Add it below."
          />
        )}

        {quote.isError && !quote.isFetching && (
          <View style={styles.quoteError} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={20} color={colors.warning} />
            <Text style={styles.quoteErrorText}>
              {q ? 'Could not refresh prices. ' : 'Could not load prices. '}
              {errorMessage(quote.error)}
            </Text>
            <Pressable onPress={() => void quote.refetch()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retry loading prices">
              <Text style={styles.link}>Retry</Text>
            </Pressable>
          </View>
        )}

        {/* Items */}
        <Section>
          {q && <FreeDeliveryProgress quote={q} />}
          {cart.items.map((item, idx) => {
            const line = lineFor(item);
            return (
              <View key={item.key} style={[styles.item, idx > 0 && styles.itemDivider]}>
                <ProductImage uri={item.imageUrl} kind={item.kind} slug={item.productSlug} style={styles.thumb} emojiSize={22} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={styles.itemMeta} numberOfLines={2}>
                    {item.variantLabel}
                    {item.cutName ? ` · ${item.cutName}` : ''}
                  </Text>
                  {line && line.netWeightG !== line.grossWeightG && !line.issue ? (
                    <Text style={styles.itemNet}>You get ~{weight(line.netWeightG * item.quantity)}</Text>
                  ) : null}
                  {line?.issue === 'OUT_OF_STOCK' || line?.issue === 'UNAVAILABLE' ? (
                    <Text style={styles.issue}>Sold out – please remove</Text>
                  ) : line?.issue === 'INSUFFICIENT_STOCK' ? (
                    <Text style={styles.issue}>Only {line.available} left</Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 8 }}>
                  <Stepper size="sm" value={item.quantity} onChange={(v) => cart.setQty(item.key, v)} />
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.itemPrice}>{rupee(line?.lineTotal ?? item.price * item.quantity)}</Text>
                    {item.mrp > item.price && <Text style={styles.itemMrp}>{rupee(item.mrp * item.quantity)}</Text>}
                  </View>
                </View>
              </View>
            );
          })}
          {hasIssues && <Button title="Remove unavailable items" variant="secondary" size="sm" onPress={fixIssues} />}
          <Pressable style={styles.addMore} onPress={() => router.navigate('/(tabs)')} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <Text style={styles.addMoreText}>Add more items</Text>
          </Pressable>
        </Section>

        {/* Delivery address */}
        <Section icon="location-outline" title="Delivery address">
          <Pressable
            style={styles.rowLink}
            onPress={() => {
              if (!loggedIn) return router.push('/login');
              if (address) router.push({ pathname: '/addresses', params: { select: '1' } });
              else router.push({ pathname: '/addresses/edit', params: { select: '1' } });
            }}>
            <View style={{ flex: 1 }}>
              {loggedIn && address ? (
                <>
                  <Text style={styles.rowTitle}>{address.label === 'OTHER' ? address.name : address.label[0] + address.label.slice(1).toLowerCase()}</Text>
                  <Text style={styles.rowSub} numberOfLines={2}>
                    {[address.line1, address.line2, address.landmark, address.city, address.pincode].filter(Boolean).join(', ')}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.rowTitle}>{loggedIn ? 'Add your full address' : 'Login to add your address'}</Text>
                  <Text style={styles.rowSub}>So our delivery partner can find you easily</Text>
                </>
              )}
            </View>
            <Text style={styles.link}>{!loggedIn ? 'Login' : address ? 'Change' : 'Add'}</Text>
          </Pressable>
          {addressOutside && area.data && !area.data.serviceable ? (
            <View style={styles.issueBox}>
              <Text style={styles.issue}>We can&apos;t deliver to this address.</Text>
              <Text style={styles.issueSub}>{area.data.message} Please choose another address.</Text>
            </View>
          ) : null}
        </Section>

        {/* Delivery time */}
        <Section icon="time-outline" title="Delivery time">
          <DeliveryPicker
            options={delivery.data}
            deliveryType={cart.deliveryType}
            slot={cart.slot}
            expressFee={q?.fees.express ?? 0}
            onExpress={() => cart.set({ deliveryType: 'EXPRESS' })}
            onSlot={(slot) => cart.set({ deliveryType: 'SCHEDULED', slot })}
          />
        </Section>

        {/* Offers & wallet */}
        <Section icon="pricetag-outline" title="Offers & savings">
          {q?.coupon?.valid ? (
            <View style={styles.couponApplied}>
              <Ionicons name="checkmark-circle" size={24} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={styles.couponCode}>
                  {q.coupon.code} applied{q.coupon.autoApplied ? ' · best offer' : ''}
                </Text>
                <Text style={styles.couponMsg}>{q.coupon.message}</Text>
              </View>
              <Pressable onPress={cart.removeCoupon} hitSlop={10}>
                <Text style={[styles.link, { color: colors.textMuted }]}>Remove</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {q?.coupon && !q.coupon.valid ? <Text style={styles.issue}>{q.coupon.message}</Text> : null}
              {q?.bestCoupon ? (
                <Pressable style={styles.bestOffer} onPress={() => cart.applyCoupon(q.bestCoupon!.code)}>
                  <Ionicons name="pricetag" size={18} color={colors.primary} />
                  <Text style={{ flex: 1, fontSize: 14, color: colors.text }}>
                    Save <Text style={{ fontWeight: '700' }}>{rupee(q.bestCoupon.discount)}</Text> with {q.bestCoupon.code}
                  </Text>
                  <Text style={styles.link}>Apply</Text>
                </Pressable>
              ) : null}
            </>
          )}
          {showCode ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={codeInput}
                onChangeText={(t) => setCodeInput(t.toUpperCase())}
                placeholder="Enter coupon code"
                placeholderTextColor={colors.textFaint}
                autoCapitalize="characters"
                autoFocus
                style={styles.codeInput}
              />
              <Button
                title="Apply"
                variant="dark"
                disabled={codeInput.trim().length < 3}
                onPress={() => {
                  cart.applyCoupon(codeInput);
                  setShowCode(false);
                  setCodeInput('');
                }}
              />
            </View>
          ) : (
            <View style={styles.offerLinks}>
              <Pressable onPress={() => setShowCode(true)} hitSlop={6}>
                <Text style={styles.link}>Have a coupon code?</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/offers')} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.link}>All offers</Text>
                <Ionicons name="chevron-forward" size={15} color={colors.primary} />
              </Pressable>
            </View>
          )}
          {loggedIn && (q?.summary.walletBalance ?? 0) > 0 && (
            <View style={styles.wallet}>
              <Ionicons name="wallet-outline" size={22} color={colors.ocean} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Use wallet balance</Text>
                <Text style={styles.rowSub}>Available {rupee(q!.summary.walletBalance)}</Text>
              </View>
              <Switch
                value={cart.useWallet}
                onValueChange={(v) => cart.set({ useWallet: v })}
                trackColor={{ true: colors.primary, false: colors.border }}
                thumbColor="#fff"
              />
            </View>
          )}
        </Section>

        {/* Payment */}
        <Section icon="card-outline" title="Payment method">
          <View style={{ gap: spacing.sm }}>
            {(
              [
                { key: 'RAZORPAY', icon: 'phone-portrait-outline', title: 'Pay online', sub: 'UPI, cards, net banking & wallets' },
                { key: 'COD', icon: 'cash-outline', title: 'Pay on delivery', sub: 'Cash or UPI at your doorstep' },
              ] as const
            ).map((m) => {
              const selected = cart.paymentMethod === m.key;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => cart.set({ paymentMethod: m.key })}
                  style={[styles.pay, selected && styles.payActive]}>
                  <Ionicons name={m.icon} size={22} color={selected ? colors.primary : colors.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{m.title}</Text>
                    <Text style={styles.rowSub}>{m.sub}</Text>
                  </View>
                  <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.primary : colors.borderStrong} />
                </Pressable>
              );
            })}
          </View>
        </Section>

        {/* Delivery instructions */}
        <Section icon="chatbubble-ellipses-outline" title="Delivery instructions">
          <View style={styles.chips}>
            {INSTRUCTIONS.map((i) => (
              <Chip
                key={i}
                label={i}
                selected={cart.instructions.includes(i)}
                onPress={() =>
                  cart.set({ instructions: cart.instructions.includes(i) ? cart.instructions.filter((x) => x !== i) : [...cart.instructions, i] })
                }
              />
            ))}
          </View>
          <TextInput
            value={cart.note}
            onChangeText={(note) => cart.set({ note })}
            placeholder="Anything else? e.g. gate code, landmark"
            placeholderTextColor={colors.textFaint}
            style={styles.note}
            maxLength={200}
            multiline
          />
        </Section>

        {/* Bill */}
        {q && (
          <View onLayout={(e) => (billY.current = e.nativeEvent.layout.y)}>
            <Section icon="receipt-outline" title="Bill details">
              <BillSummary quote={q} />
            </Section>
          </View>
        )}
        {q && !q.canCheckout && q.issues.length > 0 && (
          <View style={styles.issueBox}>
            {q.issues.map((i) => (
              <Text key={i} style={styles.issue}>
                • {i}
              </Text>
            ))}
          </View>
        )}
        <View style={styles.policy}>
          <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
          <Text style={styles.policyText}>Cancel free of charge until we start packing. Refunds go instantly to your Meat Marine wallet.</Text>
        </View>
      </ScrollView>

      {/* Sticky checkout bar */}
      <View style={styles.bottom}>
        <Pressable style={{ flex: 1 }} onPress={() => scrollRef.current?.scrollTo({ y: billY.current, animated: true })} accessibilityRole="button" accessibilityLabel="View bill details">
          <Text style={styles.payValue}>{q ? rupee(payable) : '—'}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={styles.viewBill}>View bill</Text>
            <Ionicons name="chevron-up" size={14} color={colors.primary} />
          </View>
        </Pressable>
        <Button
          title={cta}
          size="lg"
          style={{ flex: 1.5 }}
          loading={placing}
          disabled={!q || (loggedIn && !!address && !addressOutside && !q.canCheckout)}
          onPress={placeOrder}
        />
      </View>
    </SafeAreaView>
  );
}

function Section({ icon, title, children }: { icon?: IconName; title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <View style={styles.sectionHead}>
          {icon && <Ionicons name={icon} size={19} color={colors.text} />}
          <Text style={styles.sectionTitle}>{title}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md, ...hairline },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 16.5, fontWeight: '700', color: colors.text },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14.5 },
  item: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  itemDivider: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  thumb: { width: 64, height: 64, borderRadius: radius.sm },
  itemName: { fontSize: 15.5, fontWeight: '700', color: colors.text, lineHeight: 20 },
  itemMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  itemNet: { fontSize: 12.5, color: colors.ocean, marginTop: 3, fontWeight: '600' },
  itemPrice: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  itemMrp: { fontSize: 12.5, color: colors.textFaint, textDecorationLine: 'line-through' },
  issue: { color: colors.danger, fontSize: 13, fontWeight: '700', marginTop: 3 },
  quoteError: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: spacing.md },
  quoteErrorText: { flex: 1, fontSize: 13.5, color: colors.text, lineHeight: 19 },
  issueBox: { backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: spacing.md },
  issueSub: { color: colors.text, fontSize: 13, marginTop: 4, lineHeight: 18 },
  addMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  addMoreText: { color: colors.primary, fontWeight: '700', fontSize: 14.5 },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  rowSub: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  couponApplied: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSoft, padding: spacing.md, borderRadius: radius.md },
  couponCode: { fontWeight: '700', fontSize: 15, color: colors.text },
  couponMsg: { color: colors.success, fontSize: 13, marginTop: 1 },
  bestOffer: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: colors.primaryTint },
  offerLinks: { flexDirection: 'row', justifyContent: 'space-between' },
  codeInput: {
    flex: 1,
    height: 48,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 15,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
    color: colors.text,
  },
  pay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  payActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  policy: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.sm, alignItems: 'flex-start' },
  policyText: { flex: 1, fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  viewBill: { color: colors.primary, fontWeight: '700', fontSize: 13.5 },
  payValue: { fontSize: 21, fontWeight: '700', color: colors.text },
});
