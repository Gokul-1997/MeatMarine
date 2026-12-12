import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@/constants/theme';
import { rupee } from '@/lib/format';
import type { Product } from '@/lib/types';
import { useCart } from '@/store/cart';
import { useAddSheet } from '@/store/sheet';
import { toCartItem } from './AddButton';
import { ProductImage } from './ProductImage';
import { ProductOptions } from './ProductOptions';
import { Button, Ionicons, Stepper } from './ui';

/** Global bottom sheet to pick weight, cleaning style & quantity in one step. */
export function AddToCartSheet() {
  const product = useAddSheet((s) => s.product);
  const close = useAddSheet((s) => s.close);
  return (
    <Modal visible={!!product} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
      {product && <SheetBody key={product.id} product={product} onDone={close} />}
    </Modal>
  );
}

function SheetBody({ product, onDone }: { product: Product; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const add = useCart((s) => s.add);
  const firstInStock = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const defaultCut = product.cutOptions.find((c) => c.isDefault) ?? product.cutOptions[0] ?? null;
  const [variantId, setVariantId] = useState(firstInStock.id);
  const [cutId, setCutId] = useState<string | null>(defaultCut?.id ?? null);
  const [qty, setQty] = useState(1);

  const item = toCartItem(product, variantId, cutId);

  return (
    <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
      <View style={styles.handle} />
      <View style={styles.header}>
        <ProductImage uri={product.imageUrl} kind={product.kind} slug={product.slug} style={styles.thumb} emojiSize={24} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>
            {product.name}
          </Text>
          {product.localName ? <Text style={styles.local}>{product.localName}</Text> : null}
        </View>
        <Pressable onPress={onDone} hitSlop={12} style={styles.close} accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView style={{ maxHeight: 470 }} contentContainerStyle={{ padding: spacing.lg }}>
        <ProductOptions product={product} variantId={variantId} cutId={cutId} onVariant={setVariantId} onCut={setCutId} />
      </ScrollView>

      <View style={styles.footer}>
        <Stepper value={qty} min={1} onChange={setQty} />
        <Button
          title={`Add${qty > 1 ? ` ${qty}` : ''} · ${rupee(item.price * qty)}`}
          icon="basket-outline"
          style={{ flex: 1 }}
          size="lg"
          onPress={() => {
            add(item, qty);
            onDone();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginTop: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  thumb: { width: 64, height: 56, borderRadius: radius.sm },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  local: { fontSize: 13.5, color: colors.ocean, marginTop: 2, fontWeight: '500' },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  footer: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
