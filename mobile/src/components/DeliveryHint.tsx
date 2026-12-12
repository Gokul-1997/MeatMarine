import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/constants/theme';
import { useDeliveryOptions } from '@/lib/queries';
import { useCanDeliver } from '@/store/location';
import { Ionicons } from './ui';

/** The soonest delivery – "Delivery in 90 mins" or "Today, 8 PM - 10 PM" – shared by every product card. */
export function useDeliveryHint(): string | null {
  const canDeliver = useCanDeliver();
  const { data } = useDeliveryOptions();
  if (!canDeliver || !data) return null;
  if (data.express.available) return `Delivery in ${data.express.etaMinutes} mins`;
  const day = data.days.find((d) => d.slots.some((s) => s.available));
  const slot = day?.slots.find((s) => s.available);
  return day && slot ? `${day.label}, ${slot.label}` : null;
}

export function DeliveryHint({ style }: { style?: StyleProp<ViewStyle> }) {
  const hint = useDeliveryHint();
  if (!hint) return null;
  return (
    <View style={[styles.row, style]}>
      <View style={styles.bolt}>
        <Ionicons name="flash" size={10} color="#fff" />
      </View>
      <Text style={styles.text} numberOfLines={1}>
        {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bolt: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.bolt, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 12.5, color: colors.textMuted, flexShrink: 1 },
});
