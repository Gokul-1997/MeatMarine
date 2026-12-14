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
import { colors, font, hairline, radius, spacing } from '@/constants/theme';
import { ApiError } from '@/lib/api';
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
  tone = 'outline',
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
  /** solid = red with white text (on product cards and photos), outline = light (cart lines) */
  tone?: 'outline' | 'solid';
  style?: StyleProp<ViewStyle>;
}) {
  const sm = size === 'sm';
  const solid = tone === 'solid';
  const ink = solid ? '#fff' : colors.primary;
  const atMax = value >= max && !onIncrement;
  const atMin = min > 0 && value <= min;
  const removes = min === 0 && value <= 1;
  return (
    <View style={[styles.stepper, solid && styles.stepperSolid, { height: sm ? 36 : 44, width: sm ? 100 : 120 }, style]}>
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
        <Ionicons name={removes ? 'trash-outline' : 'remove'} size={sm ? 17 : 20} color={ink} />
      </Pressable>
      <Text style={[styles.stepperValue, { fontSize: sm ? 15 : 17, color: ink }]} accessibilityLabel={`Quantity ${value}`}>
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
        <Ionicons name="add" size={sm ? 19 : 22} color={ink} />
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
      {icon && <Ionicons name={icon} size={15} color={selected ? colors.primary : colors.textMuted} />}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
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

/** "₹699  ₹849  18% off" – selling price, struck-out MRP and the saving in green. */
export function Price({
  price,
  mrp,
  size = 'md',
  showOff = true,
  style,
}: {
  price: number;
  mrp?: number;
  size?: 'sm' | 'md' | 'lg';
  showOff?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const fs = size === 'sm' ? 16 : size === 'lg' ? 24 : 18;
  const off = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }, style]}>
      <Text style={{ fontSize: fs, fontWeight: '700', color: colors.text }}>{rupee(price)}</Text>
      {off > 0 ? <Text style={[styles.mrp, size === 'lg' && { fontSize: 15 }]}>{rupee(mrp!)}</Text> : null}
      {off > 0 && showOff ? <Text style={[styles.off, size === 'lg' && { fontSize: 15 }]}>{off}% off</Text> : null}
    </View>
  );
}

export function Row({ label, value, bold, valueStyle, muted }: { label: string; value: string; bold?: boolean; valueStyle?: StyleProp<TextStyle>; muted?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[font.body, muted && { color: colors.textMuted }, bold && { fontWeight: '700', fontSize: 16 }]}>{label}</Text>
      <Text style={[font.body, bold && { fontWeight: '700', fontSize: 16 }, valueStyle]}>{value}</Text>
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

/**
 * Friendly empty screen: an icon in a soft circle, a title, a short message and one action.
 * `tone` colours the circle (brand red for "do something", grey for "nothing here yet").
 */
export function EmptyState({
  icon = 'fish-outline',
  tone = 'brand',
  title,
  message,
  action,
  onAction,
  secondaryAction,
  onSecondaryAction,
}: {
  icon?: IconName;
  tone?: 'brand' | 'neutral' | 'ocean' | 'warning';
  title: string;
  message?: string;
  action?: string;
  onAction?: () => void;
  secondaryAction?: string;
  onSecondaryAction?: () => void;
}) {
  const t = {
    brand: { bg: colors.primaryTint, ring: colors.primarySoft, fg: colors.primary },
    neutral: { bg: colors.surfaceMuted, ring: colors.border, fg: colors.textMuted },
    ocean: { bg: colors.oceanSoft, ring: '#D6E6FA', fg: colors.ocean },
    warning: { bg: colors.warningSoft, ring: '#FBE3BC', fg: colors.warning },
  }[tone];
  return (
    <View style={styles.center}>
      <View style={[styles.emptyRing, { backgroundColor: t.ring }]}>
        <View style={[styles.emptyIcon, { backgroundColor: t.bg }]}>
          <Ionicons name={icon} size={42} color={t.fg} />
        </View>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {action ? <Button title={action} onPress={onAction} style={{ marginTop: 22, paddingHorizontal: 32 }} /> : null}
      {secondaryAction ? (
        <Pressable onPress={onSecondaryAction} hitSlop={8} style={{ marginTop: 14 }} accessibilityRole="button">
          <Text style={styles.emptySecondary}>{secondaryAction}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** What went wrong, in words a customer understands: offline, server trouble, missing, or anything else. */
export function describeError(error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === 'NETWORK' || code === 'TIMEOUT')
    return { icon: 'cloud-offline-outline' as IconName, title: "Can't connect right now", tone: 'neutral' as const };
  if (status !== undefined && status >= 500) return { icon: 'construct-outline' as IconName, title: 'We’re fixing something', tone: 'warning' as const };
  if (status === 404) return { icon: 'search-outline' as IconName, title: 'Not found', tone: 'neutral' as const };
  return { icon: 'alert-circle-outline' as IconName, title: 'Something went wrong', tone: 'warning' as const };
}

/** Full-screen error with a retry button. Pass the error to get the right picture and title. */
export function ErrorView({ message, onRetry, error }: { message: string; onRetry?: () => void; error?: unknown }) {
  const look = describeError(error);
  return <EmptyState icon={look.icon} tone={look.tone} title={look.title} message={message} action={onRetry ? 'Try again' : undefined} onAction={onRetry} />;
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
  buttonText: { fontWeight: '700', letterSpacing: 0.1 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryTint,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  stepperSolid: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepperBtn: { width: 36, height: '100%', alignItems: 'center', justifyContent: 'center' },
  stepperValue: { flex: 1, color: colors.primary, fontWeight: '700', textAlign: 'center' },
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
  chipSelected: { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text, fontWeight: '500' },
  chipTextSelected: { color: colors.primaryDark, fontWeight: '700' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...hairline },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2 },
  sectionActionText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  mrp: { fontSize: 13, color: colors.textFaint, textDecorationLine: 'line-through' },
  off: { fontSize: 13, color: colors.saving, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  emptyRing: { width: 124, height: 124, borderRadius: 62, alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 19, fontWeight: '700', color: colors.text, marginTop: 18, textAlign: 'center', letterSpacing: -0.2 },
  emptyMessage: { fontSize: 15, color: colors.textMuted, marginTop: 6, textAlign: 'center', maxWidth: 300, lineHeight: 21 },
  emptySecondary: { color: colors.primary, fontWeight: '700', fontSize: 15 },
});
