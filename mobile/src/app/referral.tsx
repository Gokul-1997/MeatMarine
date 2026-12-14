import { Image } from 'expo-image';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Button, Card, ErrorView, LoadingView } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { rupee } from '@/lib/format';
import { useReferral } from '@/lib/queries';

export default function ReferralScreen() {
  const { data, isLoading, error, refetch } = useReferral();
  if (isLoading) return <LoadingView />;
  if (!data) return <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 }}>
      <View style={styles.hero}>
        <Image source={require('@/assets/images/emblem.png')} style={{ width: 90, height: 90 }} />
        <Text style={styles.heroTitle}>Give {rupee(data.reward)}, get {rupee(data.reward)}</Text>
        <Text style={styles.heroSub}>
          Invite friends to Meat Marine. When their first order is delivered, you both get {rupee(data.reward)} in your wallets.
        </Text>
      </View>

      <Card style={{ alignItems: 'center', gap: spacing.md }}>
        <Text style={[font.small, { fontSize: 14 }]}>Your referral code</Text>
        <Text style={styles.code}>{data.code}</Text>
        <Button title="Share with friends" icon="share-social" size="lg" style={{ alignSelf: 'stretch' }} onPress={() => Share.share({ message: data.message })} />
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{data.invited}</Text>
          <Text style={font.small}>Friends joined</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{rupee(data.earned)}</Text>
          <Text style={font.small}>Earned</Text>
        </Card>
      </View>

      <Card style={{ gap: spacing.md }}>
        <Text style={font.h3}>How it works</Text>
        {['Share your code with friends & family', 'They sign up with your code', 'Their first order gets delivered', `You both get ${rupee(data.reward)} wallet cash!`].map((s, i) => (
          <View key={s} style={styles.step}>
            <View style={styles.stepNum}>
              <Text style={styles.stepNumText}>{i + 1}</Text>
            </View>
            <Text style={[font.body, { flex: 1 }]}>{s}</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: spacing.xl, alignItems: 'center', gap: spacing.sm },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  heroSub: { color: '#FFE9E7', fontSize: 14.5, textAlign: 'center', lineHeight: 21 },
  code: { fontSize: 28, fontWeight: '700', letterSpacing: 3, color: colors.primary, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.primary, paddingHorizontal: 20, paddingVertical: 8, borderRadius: radius.md },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: 22, fontWeight: '700', color: colors.text },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNum: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: colors.primaryDark, fontWeight: '700', fontSize: 14 },
});
