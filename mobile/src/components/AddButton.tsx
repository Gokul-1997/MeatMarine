import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import type { Product } from '@/lib/types';
import { useIsLoggedIn } from '@/store/auth';
import { useCart, useProductQty } from '@/store/cart';
import { useStoreId } from '@/store/location';
import { useAddSheet } from '@/store/sheet';
import { Ionicons, Stepper, tap } from './ui';

export function toCartItem(product: Product, variantId: string, cutOptionId: string | null) {
  const v = product.variants.find((x) => x.id === variantId)!;
  const cut = product.cutOptions.find((c) => c.id === cutOptionId) ?? null;
  return {
    variantId,
    cutOptionId: cut?.id ?? null,
    productId: product.id,
    productSlug: product.slug,
    name: product.name,
    localName: product.localName,
    kind: product.kind,
    imageUrl: product.imageUrl,
    variantLabel: v.label,
    cutName: cut?.name ?? null,
    price: v.price + (cut?.extraPrice ?? 0),
    mrp: v.mrp + (cut?.extraPrice ?? 0),
  };
}

/** True when the product needs the chooser sheet (several weights or cleaning styles). */
export const needsChooser = (p: Product) => p.variants.length > 1 || p.cutOptions.length > 1;

/**
 * ADD button used on product cards. Once added it turns into a – qty + stepper.
 * Products with options open the weight / cleaning sheet on ADD and on "+".
 */
export function AddButton({ product, block, style }: { product: Product; block?: boolean; style?: StyleProp<ViewStyle> }) {
  const qty = useProductQty(product.id);
  const singleKey = useCart((s) => {
    const lines = s.items.filter((i) => i.productId === product.id);
    return lines.length === 1 ? lines[0].key : null;
  });
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const openSheet = useAddSheet((s) => s.open);
  const width = block ? '100%' : 100;

  if (!product.inStock) return <NotifyButton product={product} style={[{ width }, style]} />;

  const chooser = needsChooser(product);
  const firstVariant = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const defaultCut = product.cutOptions.find((c) => c.isDefault) ?? product.cutOptions[0] ?? null;

  if (qty > 0) {
    return (
      <View style={[{ width }, style]}>
        <Stepper
          size="sm"
          value={qty}
          style={block ? { width: '100%' } : undefined}
          onIncrement={chooser ? () => openSheet(product) : undefined}
          onChange={(v) => {
            if (singleKey) return setQty(singleKey, v);
            Alert.alert('Remove from cart', 'You added this item with different options. Choose which one to remove in your cart.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Go to cart', onPress: () => router.navigate('/cart') },
            ]);
          }}
        />
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Add ${product.name} to cart`}
      onPress={() => {
        tap();
        if (chooser) openSheet(product);
        else add(toCartItem(product, firstVariant.id, defaultCut?.id ?? null));
      }}
      style={({ pressed }) => [styles.add, { width }, pressed && { backgroundColor: colors.primaryTint }, style]}>
      <Text style={styles.addText}>ADD</Text>
      <Ionicons name="add" size={17} color={colors.primary} />
    </Pressable>
  );
}

function NotifyButton({ product, style }: { product: Product; style?: StyleProp<ViewStyle> }) {
  const loggedIn = useIsLoggedIn();
  const storeId = useStoreId();
  const [done, setDone] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Notify me when ${product.name} is back`}
      disabled={done}
      onPress={async () => {
        tap();
        if (!loggedIn) return router.push('/login');
        try {
          await api(`/catalog/products/${product.id}/notify-me`, { method: 'POST', body: { storeId } });
          setDone(true);
        } catch (e) {
          Alert.alert('Could not set reminder', errorMessage(e));
        }
      }}
      style={[styles.add, styles.notify, style]}>
      <Ionicons name={done ? 'checkmark' : 'notifications-outline'} size={15} color={colors.textMuted} />
      <Text style={styles.notifyText}>{done ? 'We’ll notify' : 'Notify me'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  add: {
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  addText: { color: colors.primary, fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },
  notify: { borderColor: colors.borderStrong, backgroundColor: colors.surfaceMuted, gap: 5 },
  notifyText: { color: colors.textMuted, fontWeight: '700', fontSize: 13.5 },
});
