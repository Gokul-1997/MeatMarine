import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Button, Ionicons, type IconName } from '@/components/ui';
import { colors, font, hairline, radius, spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { SUPPORT_PHONE, SUPPORT_WHATSAPP } from '@/lib/config';
import { rupee } from '@/lib/format';
import { queryClient, useMe } from '@/lib/queries';
import { useAuth, useIsLoggedIn } from '@/store/auth';
import { useLocationStore } from '@/store/location';

export default function AccountScreen() {
  const loggedIn = useIsLoggedIn();
  const user = useAuth((s) => s.user);
  const location = useLocationStore((s) => s.location);
  useMe();

  async function logout() {
    Alert.alert('Log out?', 'Your cart will stay on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          const { refreshToken, clear } = useAuth.getState();
          api('/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(() => undefined);
          await api('/users/me/push-token', { method: 'PUT', body: { token: null } }).catch(() => undefined);
          await clear();
          queryClient.clear();
        },
      },
    ]);
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader title="Account" subtitle={loggedIn && user ? 'Orders, addresses, wallet and help' : 'Login to see your orders and wallet'} />
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>

        {loggedIn && user ? (
          <Pressable style={styles.profile} onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel="Edit profile">
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(user.name?.trim() || 'M')[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              {user.name ? <Text style={styles.name}>{user.name}</Text> : <Text style={[styles.name, { color: colors.primary }]}>Add your name</Text>}
              <Text style={styles.phone}>+91 {user.phone}</Text>
            </View>
            <View style={styles.editPill}>
              <Ionicons name="create-outline" size={15} color={colors.primary} />
              <Text style={styles.editText}>Edit</Text>
            </View>
          </Pressable>
        ) : (
          <View style={styles.welcome}>
            <Image source={require('@/assets/images/emblem.png')} style={styles.welcomeLogo} contentFit="contain" />
            <Text style={[font.h2, { textAlign: 'center' }]}>Welcome to Meat Marine</Text>
            <Text style={styles.welcomeText}>Login to track orders, save addresses, earn wallet cash and refer friends.</Text>
            <Button title="Login / Sign up" size="lg" onPress={() => router.push('/login')} style={{ alignSelf: 'stretch' }} />
          </View>
        )}

        {loggedIn && user && (
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Pressable style={styles.tile} onPress={() => router.push('/wallet')} accessibilityRole="button">
              <View style={[styles.tileIcon, { backgroundColor: colors.oceanSoft }]}>
                <Ionicons name="wallet" size={20} color={colors.ocean} />
              </View>
              <Text style={styles.tileValue}>{rupee(user.walletBalance)}</Text>
              <Text style={font.small}>Wallet balance</Text>
            </Pressable>
            <Pressable style={styles.tile} onPress={() => router.push('/referral')} accessibilityRole="button">
              <View style={[styles.tileIcon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="gift" size={20} color={colors.primary} />
              </View>
              <Text style={styles.tileValue}>Refer & earn</Text>
              <Text style={font.small}>Get ₹100 per friend</Text>
            </Pressable>
          </View>
        )}

        <Group title="Shopping">
          {loggedIn && <MenuItem icon="receipt-outline" label="My orders" sub="Track, reorder & rate" onPress={() => router.navigate('/(tabs)/orders')} />}
          {loggedIn && <MenuItem icon="location-outline" label="My addresses" sub="Saved delivery addresses" onPress={() => router.push('/addresses')} />}
          <MenuItem icon="navigate-outline" label="Delivery location" sub={location?.title ?? 'Choose your area'} onPress={() => router.push('/location')} />
          <MenuItem icon="pricetags-outline" label="Offers & coupons" sub="Today's deals for you" onPress={() => router.push('/offers')} />
          {loggedIn && <MenuItem icon="notifications-outline" label="Notifications" onPress={() => router.push('/notifications')} />}
          <MenuItem icon="scale-outline" label="Fair Weight Guarantee" sub="Pay only for what you get" onPress={() => router.push('/fair-weight')} last />
        </Group>

        <Group title="Help & support">
          <MenuItem icon="logo-whatsapp" label="Chat on WhatsApp" sub="Order help, refunds & feedback" onPress={() => Linking.openURL(`https://wa.me/${SUPPORT_WHATSAPP}`)} />
          <MenuItem icon="call-outline" label="Call customer care" onPress={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)} last />
        </Group>

        {loggedIn && (
          <Pressable style={styles.logout} onPress={logout} accessibilityRole="button">
            <Ionicons name="log-out-outline" size={20} color={colors.danger} />
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>
        )}

        <Text style={styles.version}>Meat Marine · Fish Market · v{Constants.expoConfig?.version ?? '1.0.0'}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

function MenuItem({ icon, label, sub, onPress, last }: { icon: IconName; label: string; sub?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menu, !last && styles.menuBorder, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <View style={styles.menuIcon}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.menuText}>{label}</Text>
        {sub ? (
          <Text style={font.small} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, ...hairline },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 24, fontWeight: '700', color: colors.primary },
  name: { color: colors.text, fontSize: 18, fontWeight: '700' },
  phone: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  editPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primaryTint, borderRadius: radius.pill, paddingHorizontal: 12, height: 32 },
  editText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  welcome: { alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, ...hairline },
  welcomeLogo: { width: 72, height: 72, marginBottom: 4 },
  welcomeText: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 21, marginBottom: spacing.sm },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: 2, ...hairline },
  tileIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  tileValue: { fontSize: 17, fontWeight: '700', color: colors.text },
  groupTitle: { fontSize: 13, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.lg, ...hairline },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, minHeight: 60 },
  menuBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  menuIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  menuText: { fontSize: 16, color: colors.text, fontWeight: '600' },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: radius.lg, backgroundColor: colors.surface, ...hairline },
  logoutText: { color: colors.danger, fontWeight: '700', fontSize: 16 },
  version: { textAlign: 'center', color: colors.textFaint, fontSize: 12 },
});
