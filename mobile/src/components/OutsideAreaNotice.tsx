import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, spacing } from '@/constants/theme';
import { Ionicons } from './ui';

/** Shown while the customer browses from a place outside the delivery area. */
export function OutsideAreaNotice({
  title,
  message,
  action,
  onPress,
  style,
}: {
  title: string;
  message: string;
  action?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      style={[styles.box, style]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${title}. ${message}`}>
      <View style={styles.icon}>
        <Ionicons name="bicycle" size={20} color={colors.warning} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
      </View>
      {action ? <Text style={styles.action}>{action}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.md, backgroundColor: colors.warningSoft, borderRadius: radius.md },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  message: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  action: { color: colors.primary, fontWeight: '700', fontSize: 14.5 },
});
