import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, font, hairline, radius, shadow, spacing } from '@/constants/theme';
import { rupee } from '@/lib/format';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };

export const tap = () => void Haptics.selectionAsync().catch(() => undefined);

// ───────────── Button ─────────────

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  right?: ReactNode;
}

export function Button({ title, onPress, variant = 'primary', size = 'md', loading, disabled, icon, style, right }: ButtonProps) {
  const palette = {
    primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
    secondary: { bg: colors.primarySoft, fg: colors.primaryDark, border: colors.primarySoft },
    outline: { bg: colors.surface, fg: colors.primary, border: colors.primary },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    dark: { bg: colors.text, fg: '#fff', border: colors.text },
    light: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
  }[variant];
  const height = size === 'sm' ? 38 : size === 'lg' ? 54 : 48;
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        { height, backgroundColor: palette.bg, borderColor: palette.border, opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={palette.fg} />}
          <Text style={[styles.buttonText, { color: palette.fg, fontSize: size === 'sm' ? 14 : 16 }]} numberOfLines={1}>
            {title}
          </Text>
          {right}
        </>
      )}
    </Pressable>
  );
}

// ───────────── Quantity stepper ─────────────

export function Stepper({
  value,
  onChange,
  size = 'md',
  min = 0,
  max = 20,
  onIncrement,
  style,
}: {
  value: number;
  onChange: (v: number) => void;
  size?: 'sm' | 'md';
  /** 0 = going below 1 removes the item (shows a bin icon); 1 = can't go below 1 */
  min?: number;
  max?: number;
  /** Override for "+" (e.g. open the options sheet instead) */
  onIncrement?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const sm = size === 'sm';
  const atMax = value >= max && !onIncrement;
  const atMin = min > 0 && value <= min;
  const removes = min === 0 && value <= 1;
  return (
    <View style={[styles.stepper, { height: sm ? 36 : 44, width: sm ? 100 : 120 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={removes ? 'Remove from cart' : 'Decrease quantity'}
        hitSlop={6}
        disabled={atMin}
        onPress={() => {
          tap();
          onChange(value - 1);
        }}
        style={[styles.stepperBtn, atMin && { opacity: 0.35 }]}>
        <Ionicons name={removes ? 'trash-outline' : 'remove'} size={sm ? 17 : 20} color={colors.primary} />
      </Pressable>
      <Text style={[styles.stepperValue, { fontSize: sm ? 15 : 17 }]} accessibilityLabel={`Quantity ${value}`}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        hitSlop={6}
        disabled={atMax}
        onPress={() => {
          tap();
          if (onIncrement) onIncrement();
          else onChange(value + 1);
        }}
        style={[styles.stepperBtn, atMax && { opacity: 0.35 }]}>
        <Ionicons name="add" size={sm ? 19 : 22} color={colors.primary} />
      </Pressable>
    </View>
  );
}

// ───────────── Small pieces ─────────────

export function Chip({
  label,
  selected,
  onPress,
  icon,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={[styles.chip, selected && styles.chipSelected, style]}>
      {icon && <Ionicons name={icon} size={15} color={selected ? '#fff' : colors.textMuted} />}
      <Text style={[styles.chipText, selected && { color: '#fff', fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );
}

export type BadgeTone = 'red' | 'yellow' | 'green' | 'blue' | 'dark' | 'gray';

export function Badge({ label, tone = 'green', icon, style }: { label: string; tone?: BadgeTone; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const t = {
    red: { bg: colors.primary, fg: '#fff' },
    yellow: { bg: colors.yellowSoft, fg: '#7A5A00' },
    green: { bg: colors.successSoft, fg: colors.success },
    blue: { bg: colors.oceanSoft, fg: colors.ocean },
    dark: { bg: 'rgba(22,24,29,0.72)', fg: '#fff' },
    gray: { bg: colors.surfaceMuted, fg: colors.textMuted },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]}>
      {icon && <Ionicons name={icon} size={11} color={t.fg} />}
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
  style,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={[font.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} style={styles.sectionAction} accessibilityRole="button">
          <Text style={styles.sectionActionText}>{action}</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Price({ price, mrp, size = 'md', style }: { price: number; mrp?: number; size?: 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle> }) {
  const fs = size === 'sm' ? 16 : size === 'lg' ? 24 : 18;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }, style]}>
      <Text style={{ fontSize: fs, fontWeight: '800', color: colors.text }}>{rupee(price)}</Text>
      {mrp && mrp > price ? <Text style={[styles.mrp, size === 'lg' && { fontSize: 15 }]}>{rupee(mrp)}</Text> : null}
    </View>
  );
}

export function Row({ label, value, bold, valueStyle, muted }: { label: string; value: string; bold?: boolean; valueStyle?: StyleProp<TextStyle>; muted?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[font.body, muted && { color: colors.textMuted }, bold && { fontWeight: '800', fontSize: 16 }]}>{label}</Text>
      <Text style={[font.body, bold && { fontWeight: '800', fontSize: 16 }, valueStyle]}>{value}</Text>
    </View>
  );
}

export const Divider = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[styles.divider, style]} />;

// ───────────── States ─────────────

export function LoadingView({ label }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? <Text style={[font.small, { marginTop: 12 }]}>{label}</Text> : null}
    </View>
  );
}

/** Grey placeholder block that gently pulses while content loads. */
export function Skeleton({ width = '100%', height = 16, radius: r = 8, style }: { width?: DimensionValue; height?: DimensionValue; radius?: number; style?: StyleProp<ViewStyle> }) {
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: '#E6E8EC', opacity: pulse }, style]} />;
}

export function EmptyState({ emoji = '🐟', title, message, action, onAction }: { emoji?: string; title: string; message?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.center}>
      <View style={styles.emptyIcon}>
        <Text style={{ fontSize: 46 }}>{emoji}</Text>
      </View>
      <Text style={[font.h2, { marginTop: 16, textAlign: 'center' }]}>{title}</Text>
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {action ? <Button title={action} onPress={onAction} style={{ marginTop: 22, paddingHorizontal: 32 }} /> : null}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState emoji="🎣" title="Something went wrong" message={message} action={onRetry ? 'Try again' : undefined} onAction={onRetry} />;
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
  },
  buttonText: { fontWeight: '800', letterSpacing: 0.1 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryTint,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  stepperBtn: { width: 36, height: '100%', alignItems: 'center', justifyContent: 'center' },
  stepperValue: { flex: 1, color: colors.primary, fontWeight: '800', textAlign: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontSize: 14, color: colors.text, fontWeight: '600' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11.5, fontWeight: '800' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...hairline },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  sectionTitle: { fontSize: 19, fontWeight: '800', color: colors.text, letterSpacing: -0.2 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2 },
  sectionActionText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  mrp: { fontSize: 13, color: colors.textFaint, textDecorationLine: 'line-through' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  emptyIcon: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', ...shadow },
  emptyMessage: { fontSize: 15, color: colors.textMuted, marginTop: 6, textAlign: 'center', maxWidth: 300, lineHeight: 21 },
});
