import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { EmptyState, ErrorView, Ionicons, LoadingView } from '@/components/ui';
import { colors, font, hairline, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { formatDateTime, rupee } from '@/lib/format';
import { useWallet } from '@/lib/queries';

export default function WalletScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useWallet();
  if (isLoading) return <LoadingView />;
  // never show a ₹0 balance just because the balance could not be loaded
  if (!data) return <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />;
  return (
    <FlatList
      data={data.transactions}
      keyExtractor={(t) => t.id}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.primary} />}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 48 }}
      ListHeaderComponent={
        <View style={{ marginBottom: spacing.lg }}>
          <View style={styles.balance}>
            <View style={styles.balanceIcon}>
              <Ionicons name="wallet" size={22} color="#fff" />
            </View>
            <Text style={styles.balanceLabel}>Available balance</Text>
            <Text style={styles.balanceValue}>{rupee(data.balance)}</Text>
            <Text style={styles.balanceHint}>Used automatically at checkout. Refunds, fair-weight credits & referral rewards land here instantly.</Text>
          </View>
          <Text style={[font.h2, { marginTop: spacing.xl }]}>Transactions</Text>
        </View>
      }
      ListEmptyComponent={<EmptyState icon="wallet-outline" tone="neutral" title="No transactions yet" message="Refunds, cashback and referral rewards will show up here." />}
      renderItem={({ item }) => (
        <View style={styles.txn}>
          <View style={[styles.icon, { backgroundColor: item.type === 'CREDIT' ? colors.successSoft : colors.primarySoft }]}>
            <Ionicons name={item.type === 'CREDIT' ? 'arrow-down' : 'arrow-up'} size={19} color={item.type === 'CREDIT' ? colors.success : colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.reason}>{item.reason}</Text>
            <Text style={font.tiny}>{formatDateTime(item.createdAt)}</Text>
          </View>
          <Text style={[styles.amount, { color: item.type === 'CREDIT' ? colors.success : colors.text }]}>
            {item.type === 'CREDIT' ? '+' : '−'} {rupee(item.amount)}
          </Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  balance: { backgroundColor: colors.ocean, borderRadius: radius.lg, padding: spacing.xl },
  balanceIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  balanceLabel: { color: '#D6E6F5', fontWeight: '700', fontSize: 15 },
  balanceValue: { color: '#fff', fontSize: 36, fontWeight: '700', marginTop: 2 },
  balanceHint: { color: '#E3EEF9', fontSize: 13.5, marginTop: spacing.sm, lineHeight: 19 },
  txn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, ...hairline },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  reason: { fontSize: 14.5, fontWeight: '600', color: colors.text, lineHeight: 20 },
  amount: { fontSize: 16, fontWeight: '700' },
});
