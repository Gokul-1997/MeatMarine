import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '@/constants/theme';

/**
 * The white title bar every tab screen shares (Categories, Cart, Orders, Account):
 * a large title, a one-line subtitle and an optional button on the right.
 */
export function ScreenHeader({ title, subtitle, right, busy }: { title: string; subtitle?: string; right?: ReactNode; busy?: boolean }) {
  return (
    <View style={styles.bar}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={colors.primary} style={{ marginRight: right ? spacing.md : 0 }} /> : null}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.text, letterSpacing: -0.5 },
  subtitle: { fontSize: 13.5, color: colors.textMuted, marginTop: 2 },
});
