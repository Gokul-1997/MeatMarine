import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Chip, Ionicons } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { queryClient, useAddresses } from '@/lib/queries';
import type { Address } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useLocationStore } from '@/store/location';

export default function EditAddressScreen() {
  const { id, select } = useLocalSearchParams<{ id?: string; select?: string }>();
  const { data } = useAddresses();
  const existing = data?.addresses.find((a) => a.id === id);
  // remount the form once the address being edited has loaded
  return <AddressForm key={existing?.id ?? 'new'} existing={existing} selectAfterSave={select === '1'} />;
}

function AddressForm({ existing, selectAfterSave }: { existing?: Address; selectAfterSave: boolean }) {
  const user = useAuth((s) => s.user);
  const location = useLocationStore((s) => s.location);

  const [label, setLabel] = useState<Address['label']>(existing?.label ?? 'HOME');
  const [name, setName] = useState(existing?.name ?? user?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? user?.phone ?? '');
  const [line1, setLine1] = useState(existing?.line1 ?? '');
  const [line2, setLine2] = useState(existing?.line2 ?? '');
  const [landmark, setLandmark] = useState(existing?.landmark ?? '');
  const [city, setCity] = useState(existing?.city ?? (location?.subtitle.split(' ')[0] || ''));
  const [pincode, setPincode] = useState(existing?.pincode ?? location?.pincode ?? '');
  // exact pin comes from GPS (or the saved address); otherwise the typed address is geocoded on save
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(existing ? { lat: existing.lat, lng: existing.lng } : null);
  const [isDefault, setIsDefault] = useState(existing?.isDefault ?? false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  async function locateMe() {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') return Alert.alert('Permission needed', 'Allow location access to auto-fill your address.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      const [addr] = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      if (addr) {
        if (addr.street || addr.district) setLine2([addr.street, addr.district].filter(Boolean).join(', '));
        if (addr.city) setCity(addr.city);
        if (addr.postalCode) setPincode(addr.postalCode);
      }
    } catch (e) {
      Alert.alert('Could not get location', errorMessage(e));
    } finally {
      setLocating(false);
    }
  }

  async function resolveCoords() {
    if (pin) return pin;
    try {
      const query = [line1, line2, landmark, city, pincode, 'India'].map((x) => x.trim()).filter(Boolean).join(', ');
      const [hit] = await Location.geocodeAsync(query);
      if (hit) return { lat: hit.latitude, lng: hit.longitude };
    } catch {
      /* platform geocoder unavailable – fall back below */
    }
    // last resort: the customer's own point from the location screen. Not when it is only the store's
    // position (typed pincode) or a place outside the delivery area: the order check would be wrong.
    return location && location.exact !== false && location.deliverable !== false ? { lat: location.lat, lng: location.lng } : null;
  }

  async function save() {
    setSaving(true);
    try {
      const coords = await resolveCoords();
      if (!coords) {
        Alert.alert('Location needed', 'Tap "Use current location" so our delivery partner can find you.');
        return;
      }
      const body = {
        label,
        name: name.trim(),
        phone: phone.trim(),
        line1: line1.trim(),
        line2: line2.trim() || undefined,
        landmark: landmark.trim() || undefined,
        city: city.trim(),
        pincode: pincode.trim(),
        lat: coords.lat,
        lng: coords.lng,
        isDefault,
      };
      const res = existing
        ? await api<{ address: Address }>(`/users/addresses/${existing.id}`, { method: 'PATCH', body })
        : await api<{ address: Address }>('/users/addresses', { method: 'POST', body });
      await queryClient.invalidateQueries({ queryKey: ['addresses'] });
      if (selectAfterSave || !existing) useCart.getState().set({ addressId: res.address.id });
      router.back();
    } catch (e) {
      Alert.alert('Please check the address', errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const valid = name.trim().length >= 2 && /^[6-9]\d{9}$/.test(phone) && line1.trim().length >= 3 && city.trim().length >= 2 && /^\d{6}$/.test(pincode);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: existing ? 'Edit address' : 'Add address' }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Button title={pin ? 'Update pin with current location' : 'Use current location'} icon="locate" variant="secondary" loading={locating} onPress={locateMe} />
        {pin ? (
          <View style={styles.pinned}>
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.coords}>Exact location pinned</Text>
          </View>
        ) : (
          <Text style={styles.hint}>We&apos;ll locate this address from the details below. Pinning your exact location helps our rider reach you faster.</Text>
        )}

        <Field label="House / flat no., building *" value={line1} onChangeText={setLine1} placeholder="e.g. 12B, Sea Breeze Apartments" />
        <Field label="Street / area" value={line2} onChangeText={setLine2} placeholder="e.g. Main Road, near bus stand" />
        <Field label="Landmark" value={landmark} onChangeText={setLandmark} placeholder="e.g. Opp. Phoenix Mall" />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Field label="City *" value={city} onChangeText={setCity} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Pincode *" value={pincode} onChangeText={(t) => setPincode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
          </View>
        </View>
        <Field label="Receiver's name *" value={name} onChangeText={setName} />
        <Field label="Receiver's phone *" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(-10))} keyboardType="phone-pad" />

        <Text style={styles.label}>Save as</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['HOME', 'WORK', 'OTHER'] as const).map((l) => (
            <Chip
              key={l}
              label={l[0] + l.slice(1).toLowerCase()}
              icon={l === 'HOME' ? 'home-outline' : l === 'WORK' ? 'briefcase-outline' : 'location-outline'}
              selected={label === l}
              onPress={() => setLabel(l)}
            />
          ))}
        </View>
        <View style={styles.defaultRow}>
          <Text style={font.body}>Make this my default address</Text>
          <Switch value={isDefault} onValueChange={setIsDefault} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" />
        </View>

        <Button title="Save address" size="lg" loading={saving} disabled={!valid} onPress={save} style={{ marginTop: spacing.md }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field(props: { label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; keyboardType?: 'default' | 'number-pad' | 'phone-pad' }) {
  return (
    <View>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={colors.textFaint}
        keyboardType={props.keyboardType ?? 'default'}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coords: { fontSize: 13.5, color: colors.success, fontWeight: '700' },
  hint: { fontSize: 13.5, color: colors.textMuted, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  input: {
    height: 50,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 16,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  defaultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
});
