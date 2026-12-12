import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadow } from '@/constants/theme';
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
 * Add button on product cards. Once added it turns into a red – qty + stepper.
 * Products with options open the weight / cleaning sheet on Add and on "+".
 *
 * - `inline` (default): "Add +" button next to the price
 * - `overlay`: a white "+" square sitting on the corner of the photo
 */
export function AddButton({ product, variant = 'inline', style }: { product: Product; variant?: 'inline' | 'overlay'; style?: StyleProp<ViewStyle> }) {
  const qty = useProductQty(product.id);
  const singleKey = useCart((s) => {
    const lines = s.items.filter((i) => i.productId === product.id);
    return lines.length === 1 ? lines[0].key : null;
  });
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const openSheet = useAddSheet((s) => s.open);
  const overlay = variant === 'overlay';

  if (!product.inStock) return <NotifyButton product={product} overlay={overlay} style={style} />;

  const chooser = needsChooser(product);
  const firstVariant = product.variants.find((v) => v.inStock) ?? product.variants[0];
  const defaultCut = product.cutOptions.find((c) => c.isDefault) ?? product.cutOptions[0] ?? null;

  if (qty > 0) {
    return (
      <Stepper
        size="sm"
        tone="solid"
        value={qty}
        style={[overlay ? styles.overlayStepper : styles.inline, style]}
        onIncrement={chooser ? () => openSheet(product) : undefined}
        onChange={(v) => {
          if (singleKey) return setQty(singleKey, v);
          Alert.alert('Remove from cart', 'You added this item with different options. Choose which one to remove in your cart.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Go to cart', onPress: () => router.navigate('/cart') },
          ]);
        }}
      />
    );
  }

  const onAdd = () => {
    tap();
    if (chooser) openSheet(product);
    else add(toCartItem(product, firstVariant.id, defaultCut?.id ?? null));
  };

  if (overlay) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${product.name} to cart`}
        hitSlop={6}
        onPress={onAdd}
        style={({ pressed }) => [styles.plus, pressed && { backgroundColor: colors.primaryTint }, style]}>
        <Ionicons name="add" size={26} color={colors.primary} />
      </Pressable>
    );
  }

  return (
    <View style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${product.name} to cart`}
        onPress={onAdd}
        style={({ pressed }) => [styles.inline, styles.add, pressed && { backgroundColor: colors.primaryDark }]}>
        <Text style={styles.addText}>Add</Text>
        <Ionicons name="add" size={18} color="#fff" />
      </Pressable>
      {chooser ? <Text style={styles.options}>{optionsLabel(product)}</Text> : null}
    </View>
  );
}

/** "2 sizes", "3 cuts", "2 sizes · 3 cuts" under the Add button */
function optionsLabel(p: Product) {
  const parts: string[] = [];
  if (p.variants.length > 1) parts.push(`${p.variants.length} sizes`);
  if (p.cutOptions.length > 1) parts.push(`${p.cutOptions.length} cuts`);
  return parts.join(' · ');
}

function NotifyButton({ product, overlay, style }: { product: Product; overlay: boolean; style?: StyleProp<ViewStyle> }) {
  const loggedIn = useIsLoggedIn();
  const storeId = useStoreId();
  const [done, setDone] = useState(false);
  const onPress = async () => {
    tap();
    if (!loggedIn) return router.push('/login');
    try {
      await api(`/catalog/products/${product.id}/notify-me`, { method: 'POST', body: { storeId } });
      setDone(true);
    } catch (e) {
      Alert.alert('Could not set reminder', errorMessage(e));
    }
  };
  const label = done ? 'We’ll notify you' : 'Notify me';
  if (overlay) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={done ? `We will tell you when ${product.name} is back` : `Notify me when ${product.name} is back`}
        disabled={done}
        hitSlop={6}
        onPress={onPress}
        style={[styles.plus, style]}>
        <Ionicons name={done ? 'checkmark' : 'notifications-outline'} size={20} color={colors.textMuted} />
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Notify me when ${product.name} is back`}
      disabled={done}
      onPress={onPress}
      style={[styles.inline, styles.notify, style]}>
      <Ionicons name={done ? 'checkmark' : 'notifications-outline'} size={15} color={colors.textMuted} />
      <Text style={styles.notifyText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  inline: { width: 100, height: 38 },
  add: {
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  addText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  options: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: 5 },
  plus: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  overlayStepper: { width: 104, height: 38, ...shadow },
  notify: {
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 6,
  },
  notifyText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
});
