import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, Ionicons, type IconName } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';

const STEPS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'scale-outline', title: 'We weigh every item', body: 'Before cleaning, each item in your order is weighed on a calibrated scale and the weight is recorded against your order.' },
  { icon: 'eye-outline', title: 'You see the actual weight', body: 'The packed weight shows up in your order details, next to what you ordered. No guesswork.' },
  { icon: 'cash-outline', title: 'Short weight? Auto refund', body: 'If an item is lighter than ordered (beyond a 2% tolerance), we refund the difference automatically – to your wallet for prepaid orders, or we simply collect less on delivery.' },
  { icon: 'cut-outline', title: 'Know your net weight', body: 'Cleaning removes scales, head, gut or shell. We show the approximate net weight you receive for every cleaning style before you order.' },
];

export default function FairWeightScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 }}>
      <View style={styles.hero}>
        <Ionicons name="shield-checkmark" size={48} color="#fff" />
        <Text style={styles.title}>Pay only for what you get</Text>
        <Text style={styles.sub}>Our Fair Weight Guarantee is built into every order – no claims, no calls, no waiting.</Text>
      </View>
      {STEPS.map((s) => (
        <Card key={s.title} style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={styles.icon}>
            <Ionicons name={s.icon} size={22} color={colors.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={font.h3}>{s.title}</Text>
            <Text style={[font.small, { fontSize: 14, lineHeight: 20, marginTop: 4 }]}>{s.body}</Text>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.success, borderRadius: radius.lg, padding: spacing.xl, alignItems: 'center', gap: spacing.sm },
  title: { color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' },
  sub: { color: '#E6F4EA', textAlign: 'center', fontSize: 14.5, lineHeight: 21 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
});
