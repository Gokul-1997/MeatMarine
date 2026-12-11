import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import type { User } from '@/lib/types';
import { useAuth } from '@/store/auth';

export default function ProfileScreen() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/users/me', { method: 'PATCH', body: { name: name.trim(), email: email.trim() } });
      setUser(res.user);
      router.back();
    } catch (e) {
      Alert.alert('Could not save', errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }} keyboardShouldPersistTaps="handled">
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{(name.trim() || 'M')[0].toUpperCase()}</Text>
      </View>
      <Text style={styles.label}>Mobile number</Text>
      <TextInput value={`+91 ${user?.phone ?? ''}`} editable={false} style={[styles.input, styles.inputLocked]} />
      <Text style={[font.tiny, { marginBottom: spacing.sm }]}>Your mobile number is your login, so it can&apos;t be changed here.</Text>
      <Text style={styles.label}>Full name</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        style={[styles.input, { marginBottom: spacing.sm }]}
        placeholder="Your name"
        placeholderTextColor={colors.textFaint}
        autoComplete="name"
        textContentType="name"
      />
      <Text style={styles.label}>Email (optional, for invoices)</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        style={styles.input}
        placeholder="you@example.com"
        placeholderTextColor={colors.textFaint}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <Button title="Save changes" size="lg" loading={saving} disabled={name.trim().length < 2} onPress={save} style={{ marginTop: spacing.xl }} />
      {name.trim().length < 2 && <Text style={[font.tiny, { textAlign: 'center', marginTop: 4 }]}>Enter your name to save</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginVertical: spacing.md },
  avatarText: { fontSize: 32, fontWeight: '900', color: colors.primary },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  input: { height: 50, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.surface, color: colors.text },
  inputLocked: { color: colors.textMuted, backgroundColor: colors.surfaceMuted, borderColor: colors.border },
});
