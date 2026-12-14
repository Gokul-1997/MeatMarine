import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router, useCanGoBack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Ionicons } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { queryClient, useAddresses } from '@/lib/queries';
import type { Serviceability, StoreInfo } from '@/lib/types';
import { useCart } from '@/store/cart';
import { useLocationStore } from '@/store/location';

interface Lookup {
  lat?: number;
  lng?: number;
  pincode?: string | null;
  title: string;
  subtitle: string;
}

export default function LocationScreen() {
  // supports deep links like meatmarine://location?pincode=600042 (marketing SMS / WhatsApp)
  const params = useLocalSearchParams<{ pincode?: string }>();
  const hasLocation = useLocationStore((s) => !!s.location);
  const canGoBack = useCanGoBack();
  const setLocation = useLocationStore((s) => s.setLocation);
  const ensureStore = useCart((s) => s.ensureStore);
  const { data: addressData } = useAddresses();

  const [pincode, setPincode] = useState(params.pincode ?? '');
  const [busy, setBusy] = useState<'gps' | 'pin' | 'browse' | string | null>(null);
  const [unserviceable, setUnserviceable] = useState<(Lookup & { message: string; browseStore: StoreInfo | null }) | null>(null);
  const [requested, setRequested] = useState(false);

  async function check(lookup: Lookup) {
    const params = new URLSearchParams();
    if (lookup.lat !== undefined && lookup.lng !== undefined) {
      params.set('lat', String(lookup.lat));
      params.set('lng', String(lookup.lng));
    }
    if (lookup.pincode && /^\d{6}$/.test(lookup.pincode)) params.set('pincode', lookup.pincode);
    const res = await api<Serviceability>(`/stores/serviceability?${params}`, { auth: false });
    if (!res.serviceable) {
      setUnserviceable({ ...lookup, message: res.message, browseStore: res.nearestStore ?? null });
      setRequested(false);
      return;
    }
    await choose(lookup, res.store, true);
  }

  /** Save the location and open the shop. Outside the delivery area (deliverable = false) it is browse-only. */
  async function choose(lookup: Lookup, store: StoreInfo, deliverable: boolean) {
    const exact = lookup.lat !== undefined && lookup.lng !== undefined;
    setLocation({
      lat: lookup.lat ?? store.lat,
      lng: lookup.lng ?? store.lng,
      exact,
      pincode: lookup.pincode ?? null,
      title: lookup.title,
      subtitle: lookup.subtitle,
      storeId: store.id,
      storeName: store.name,
      deliverable,
    });
    ensureStore(store.id);
    await queryClient.invalidateQueries();
    router.replace('/(tabs)');
  }

  async function browseAnyway() {
    if (!unserviceable?.browseStore) return;
    setBusy('browse');
    try {
      await choose(unserviceable, unserviceable.browseStore, false);
    } catch (e) {
      Alert.alert('Could not open the shop', errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function locateMe() {
    setBusy('gps');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Location permission needed', 'Please allow location access, or enter your pincode instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude: lat, longitude: lng } = pos.coords;
      let title = 'Current location';
      let subtitle = '';
      let pin: string | null = null;
      try {
        const [addr] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (addr) {
          title = addr.district ?? addr.subregion ?? addr.name ?? addr.city ?? title;
          subtitle = [addr.city, addr.postalCode].filter(Boolean).join(' ');
          pin = addr.postalCode ?? null;
        }
      } catch {
        /* reverse geocoding is optional */
      }
      await check({ lat, lng, pincode: pin, title, subtitle });
    } catch (e) {
      Alert.alert('Could not get location', errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function lookupPincode(pin = pincode) {
    if (!/^\d{6}$/.test(pin)) return Alert.alert('Invalid pincode', 'Please enter a valid 6 digit pincode');
    setBusy('pin');
    try {
      await check({ pincode: pin, title: `Pincode ${pin}`, subtitle: 'Set your exact address at checkout' });
    } catch (e) {
      Alert.alert('Could not check this pincode', errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  // deep-linked pincode: look it up once the screen is mounted
  useEffect(() => {
    const pin = params.pincode;
    if (!pin || !/^\d{6}$/.test(pin)) return;
    const t = setTimeout(() => void lookupPincode(pin), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.pincode]);

  async function notifyMe() {
    if (!unserviceable) return;
    try {
      await api('/stores/service-request', {
        method: 'POST',
        auth: false,
        body: {
          lat: unserviceable.lat ?? 0,
          lng: unserviceable.lng ?? 0,
          pincode: unserviceable.pincode ?? undefined,
        },
      });
      setRequested(true);
    } catch (e) {
      Alert.alert('Could not save your request', errorMessage(e));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.hero}>
        <SafeAreaView edges={['top']}>
          <View style={styles.topRow}>
            {hasLocation && canGoBack && (
              <Pressable onPress={() => router.back()} style={styles.close} hitSlop={10} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
            )}
          </View>
          <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="contain" />
          <Text style={styles.tagline}>Fresh fish & meat, cleaned the way you like it</Text>
          <View style={styles.perks}>
            {(
              [
                ['water-outline', 'Fresh every day'],
                ['cut-outline', 'Cut your way'],
                ['shield-checkmark-outline', 'Fair weight'],
              ] as const
            ).map(([icon, label]) => (
              <View key={label} style={styles.perk}>
                <Ionicons name={icon} size={14} color="#fff" />
                <Text style={styles.perkText}>{label}</Text>
              </View>
            ))}
          </View>
        </SafeAreaView>
        <View pointerEvents="none" style={[styles.glow, { width: 240, height: 240, top: -110, right: -70 }]} />
        <View pointerEvents="none" style={[styles.glow, { width: 160, height: 160, bottom: -70, left: -50 }]} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={font.h1}>Where should we deliver?</Text>
          <Text style={[font.small, { fontSize: 14, marginTop: 4, marginBottom: spacing.lg }]}>
            We&apos;ll show fresh stock & delivery slots from your nearest Meat Marine store.
          </Text>

          {unserviceable ? (
            <Card style={{ marginBottom: spacing.lg, gap: 10 }}>
              <View style={styles.farIcon}>
                <Ionicons name="map-outline" size={30} color={colors.warning} />
              </View>
              <Text style={[font.h3, { textAlign: 'center' }]}>Not delivering here yet</Text>
              <Text style={[font.small, { textAlign: 'center', fontSize: 13 }]}>{unserviceable.message}</Text>
              {unserviceable.browseStore ? (
                <>
                  <Button title="Browse products anyway" icon="storefront-outline" loading={busy === 'browse'} onPress={browseAnyway} />
                  <Text style={styles.browseHint}>See all products and prices. To order, choose a delivery address inside our area.</Text>
                </>
              ) : null}
              {requested ? (
                <Text style={styles.requested}>✓ Thanks! We&apos;ll notify you when we arrive.</Text>
              ) : (
                <Button title="Notify me when you're here" variant="secondary" onPress={notifyMe} />
              )}
              <Button title="Try another location" variant="ghost" onPress={() => setUnserviceable(null)} />
            </Card>
          ) : null}

          <Button
            title="Use my current location"
            icon="locate"
            size="lg"
            loading={busy === 'gps'}
            onPress={locateMe}
          />

          <View style={styles.orRow}>
            <View style={styles.line} />
            <Text style={styles.or}>OR</Text>
            <View style={styles.line} />
          </View>

          <View style={styles.pinRow}>
            <TextInput
              value={pincode}
              onChangeText={(t) => setPincode(t.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter pincode"
              placeholderTextColor={colors.textFaint}
              keyboardType="number-pad"
              maxLength={6}
              style={styles.input}
              returnKeyType="done"
              onSubmitEditing={() => lookupPincode()}
            />
            <Button title="Check" variant="dark" loading={busy === 'pin'} onPress={() => lookupPincode()} disabled={pincode.length !== 6} style={{ paddingHorizontal: 22 }} />
          </View>

          {addressData?.addresses.length ? (
            <View style={{ marginTop: spacing.xl }}>
              <Text style={[font.h3, { marginBottom: spacing.sm }]}>Saved addresses</Text>
              {addressData.addresses.map((a) => (
                <Pressable
                  key={a.id}
                  style={styles.address}
                  onPress={async () => {
                    setBusy(a.id);
                    try {
                      useCart.getState().set({ addressId: a.id });
                      await check({ lat: a.lat, lng: a.lng, pincode: a.pincode, title: a.line2 || a.line1, subtitle: `${a.city} ${a.pincode}` });
                    } catch (e) {
                      Alert.alert('Could not check this location', errorMessage(e));
                    } finally {
                      setBusy(null);
                    }
                  }}>
                  <Ionicons name={a.label === 'WORK' ? 'briefcase-outline' : a.label === 'HOME' ? 'home-outline' : 'location-outline'} size={20} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={font.h3}>{a.label === 'OTHER' ? a.name : a.label[0] + a.label.slice(1).toLowerCase()}</Text>
                    <Text style={font.small} numberOfLines={1}>
                      {[a.line1, a.line2, a.city, a.pincode].filter(Boolean).join(', ')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.primary, paddingBottom: spacing.xl, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  glow: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.07)' },
  perks: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 6, marginTop: spacing.md, paddingHorizontal: spacing.lg },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5 },
  perkText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  farIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  topRow: { height: 44, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: spacing.lg },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  logo: { width: '76%', aspectRatio: 976 / 364, alignSelf: 'center', marginTop: spacing.xs },
  tagline: { color: '#fff', textAlign: 'center', marginTop: spacing.sm, fontSize: 14, fontWeight: '600', opacity: 0.95 },
  body: { padding: spacing.xl, paddingBottom: 60 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: spacing.xl },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { color: colors.textFaint, fontWeight: '700', fontSize: 12 },
  pinRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    height: 48,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 16,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  requested: { color: colors.success, fontWeight: '700', textAlign: 'center' },
  browseHint: { fontSize: 12.5, color: colors.textMuted, textAlign: 'center', lineHeight: 17, marginTop: -2 },
  address: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
