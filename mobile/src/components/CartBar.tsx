import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@/constants/theme';
import { rupee } from '@/lib/format';
import { useCartCount, useCartTotal } from '@/store/cart';
import { Ionicons } from './ui';

/** Space to leave under scrolling content so the cart bar never hides the last row. */
export const CART_BAR_SPACE = 84;

/**
 * "View cart" bar docked at the bottom of browsing screens.
 * Pass `inset` on screens without the tab bar so it clears the home indicator.
 */
export function CartBar({ inset = false }: { inset?: boolean }) {
  const insets = useSafeAreaInsets();
  const count = useCartCount();
  const total = useCartTotal();
  if (count === 0) return null;
  return (
    <View style={[styles.dock, { paddingBottom: inset ? Math.max(insets.bottom, spacing.md) : spacing.md }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${count} items, ${rupee(total)}`}
        onPress={() => router.navigate('/cart')}
        style={({ pressed }) => [styles.bar, pressed && { backgroundColor: colors.primaryDark }]}>
        <View style={styles.iconWrap}>
          <Ionicons name="basket" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.total}>{rupee(total)}</Text>
          <Text style={styles.count}>
            {count} item{count > 1 ? 's' : ''} in cart
          </Text>
        </View>
        <Text style={styles.cta}>View cart</Text>
        <Ionicons name="chevron-forward" size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 10,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 58,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 12,
  },
  iconWrap: { width: 38, height: 38, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  total: { color: '#fff', fontSize: 17, fontWeight: '800' },
  count: { color: '#FFE3E1', fontSize: 12.5, fontWeight: '600', marginTop: 1 },
  cta: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
