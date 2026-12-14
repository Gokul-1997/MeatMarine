import { useEffect } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { EmptyState, ErrorView, Ionicons, LoadingView, type IconName } from '@/components/ui';
import { colors, font, hairline, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { openDeeplink } from '@/lib/deeplink';
import { timeAgo } from '@/lib/format';
import { queryClient, useNotifications } from '@/lib/queries';

/** Icon + tint for a notification, from its deep-link type and title. */
function lookFor(type: string | undefined, title: string): { icon: IconName; fg: string; bg: string } {
  const t = title.toLowerCase();
  if (t.includes('refund') || t.includes('wallet')) return { icon: 'wallet', fg: colors.success, bg: colors.successSoft };
  if (t.includes('cancel')) return { icon: 'close-circle', fg: colors.textMuted, bg: colors.surfaceMuted };
  if (t.includes('deliver')) return { icon: t.includes('out for') ? 'bicycle' : 'checkmark-circle', fg: colors.success, bg: colors.successSoft };
  if (type === 'order') return { icon: 'receipt', fg: colors.ocean, bg: colors.oceanSoft };
  if (type === 'product') return { icon: 'fish', fg: colors.primary, bg: colors.primarySoft };
  return { icon: 'notifications', fg: colors.primary, bg: colors.primarySoft };
}

export default function NotificationsScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useNotifications();

  // mark everything read when the screen is opened
  useEffect(() => {
    if (data?.unread) {
      api('/users/notifications/read-all', { method: 'POST' })
        .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
        .catch(() => undefined);
    }
  }, [data?.unread]);

  if (isLoading) return <LoadingView />;
  if (!data) return <ErrorView message={errorMessage(error)} error={error} onRetry={() => void refetch()} />;
  return (
    <FlatList
      data={data.notifications}
      keyExtractor={(n) => n.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1, paddingBottom: 48 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.primary} />}
      ListEmptyComponent={<EmptyState icon="notifications-outline" tone="neutral" title="All caught up!" message="Order updates and offers will show up here." />}
      renderItem={({ item }) => {
        const d = item.data ?? {};
        const look = lookFor(d.type, item.title);
        const opens = (d.type === 'order' && !!d.orderId) || (d.type === 'product' && !!d.slug);
        return (
          <Pressable
            disabled={!opens}
            style={({ pressed }) => [styles.card, !item.readAt && styles.unread, pressed && { opacity: 0.85 }]}
            onPress={() => {
              if (d.type === 'order' && d.orderId) openDeeplink(`order/${d.orderId}`);
              else if (d.type === 'product' && d.slug) openDeeplink(`product/${d.slug}`);
            }}>
            <View style={[styles.icon, { backgroundColor: look.bg }]}>
              <Ionicons name={look.icon} size={20} color={look.fg} />
              {!item.readAt && <View style={styles.dot} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={[font.tiny, { marginTop: 4 }]}>{timeAgo(item.createdAt)}</Text>
            </View>
            {opens && <Ionicons name="chevron-forward" size={18} color={colors.textFaint} style={{ alignSelf: 'center' }} />}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, ...hairline },
  unread: { backgroundColor: colors.primaryTint, borderColor: colors.primarySoft },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 0, right: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.surface },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  body: { fontSize: 14.5, color: colors.text, marginTop: 2, lineHeight: 20 },
});
