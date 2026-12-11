import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Ionicons } from '@/components/ui';
import { colors, font, radius, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { queryClient } from '@/lib/queries';
import type { User } from '@/lib/types';
import { useAuth } from '@/store/auth';

type Step = 'phone' | 'otp' | 'name';

/** Close the login modal; if it was opened directly (deep link), go home instead. */
const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

export default function LoginScreen() {
  const setSession = useAuth((s) => s.setSession);
  const setUser = useAuth((s) => s.setUser);
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [referral, setReferral] = useState('');
  const [showReferral, setShowReferral] = useState(false);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const otpRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const validPhone = /^[6-9]\d{9}$/.test(phone);

  async function sendOtp() {
    if (!validPhone) return;
    setLoading(true);
    try {
      const res = await api<{ resendAfterSeconds: number }>('/auth/otp/send', { method: 'POST', auth: false, body: { phone } });
      setStep('otp');
      setCode('');
      setResendIn(res.resendAfterSeconds);
      setTimeout(() => otpRef.current?.focus(), 300);
    } catch (e) {
      Alert.alert('Could not send OTP', errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  async function verify(otp = code) {
    if (otp.length !== 6) return;
    setLoading(true);
    try {
      const res = await api<{ accessToken: string; refreshToken: string; user: User; isNewUser: boolean }>('/auth/otp/verify', {
        method: 'POST',
        auth: false,
        body: { phone, code: otp, referralCode: referral.trim() || undefined },
      });
      await setSession(res);
      void queryClient.invalidateQueries();
      if (res.isNewUser || !res.user.name) setStep('name');
      else close();
    } catch (e) {
      setCode('');
      Alert.alert('Verification failed', errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  async function saveName() {
    if (name.trim().length < 2) return close();
    setLoading(true);
    try {
      const res = await api<{ user: User }>('/users/me', { method: 'PATCH', body: { name: name.trim() } });
      setUser(res.user);
    } catch {
      /* name is optional – don't block */
    } finally {
      setLoading(false);
      close();
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          {step === 'otp' ? (
            <Pressable onPress={() => setStep('phone')} hitSlop={10}>
              <Ionicons name="arrow-back" size={26} color={colors.text} />
            </Pressable>
          ) : (
            <View />
          )}
          {step !== 'name' && (
            <Pressable onPress={close} hitSlop={10}>
              <Ionicons name="close" size={28} color={colors.text} />
            </Pressable>
          )}
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Image source={require('@/assets/images/emblem.png')} style={styles.emblem} contentFit="contain" />

          {step === 'phone' && (
            <>
              <Text style={font.h1}>Login or sign up</Text>
              <Text style={styles.sub}>Enter your mobile number. We&apos;ll send you a one-time password.</Text>
              <View style={styles.phoneRow}>
                <Text style={styles.prefix}>🇮🇳 +91</Text>
                <TextInput
                  value={phone}
                  onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(-10))}
                  placeholder="10 digit mobile number"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={10}
                  autoFocus
                  style={styles.phoneInput}
                  onSubmitEditing={sendOtp}
                />
              </View>
              {showReferral ? (
                <TextInput
                  value={referral}
                  onChangeText={(t) => setReferral(t.toUpperCase())}
                  placeholder="Referral code (optional)"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  style={styles.referral}
                />
              ) : (
                <Pressable onPress={() => setShowReferral(true)}>
                  <Text style={styles.link}>Have a referral code?</Text>
                </Pressable>
              )}
              <Button title="Get OTP" size="lg" loading={loading} disabled={!validPhone} onPress={sendOtp} style={{ marginTop: spacing.xl }} />
              <Text style={styles.terms}>By continuing you agree to our Terms of Service & Privacy Policy.</Text>
            </>
          )}

          {step === 'otp' && (
            <>
              <Text style={font.h1}>Verify your number</Text>
              <Text style={styles.sub}>
                Enter the 6 digit OTP sent to <Text style={{ fontWeight: '800', color: colors.text }}>+91 {phone}</Text>
              </Text>
              <Pressable onPress={() => otpRef.current?.focus()} style={styles.otpBoxes}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <View key={i} style={[styles.otpBox, code.length === i && styles.otpBoxActive]}>
                    <Text style={styles.otpDigit}>{code[i] ?? ''}</Text>
                  </View>
                ))}
              </Pressable>
              {/* hidden input drives the boxes; supports SMS autofill */}
              <TextInput
                ref={otpRef}
                value={code}
                onChangeText={(t) => {
                  const v = t.replace(/\D/g, '').slice(0, 6);
                  setCode(v);
                  if (v.length === 6) void verify(v);
                }}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                maxLength={6}
                style={styles.hiddenInput}
              />
              <Button title="Verify & continue" size="lg" loading={loading} disabled={code.length !== 6} onPress={() => verify()} style={{ marginTop: spacing.xl }} />
              <View style={styles.resendRow}>
                {resendIn > 0 ? (
                  <Text style={font.small}>Resend OTP in {resendIn}s</Text>
                ) : (
                  <Pressable onPress={sendOtp}>
                    <Text style={styles.link}>Resend OTP</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}

          {step === 'name' && (
            <>
              <Text style={font.h1}>Welcome to Meat Marine! 🎉</Text>
              <Text style={styles.sub}>What should we call you?</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor={colors.textFaint}
                autoFocus
                autoComplete="name"
                textContentType="name"
                style={styles.referral}
                onSubmitEditing={saveName}
              />
              <Button title="Continue" size="lg" loading={loading} onPress={saveName} style={{ marginTop: spacing.xl }} />
              <Pressable onPress={close} style={{ marginTop: spacing.lg }}>
                <Text style={[styles.link, { textAlign: 'center' }]}>Skip for now</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  body: { padding: spacing.xl },
  emblem: { width: 84, height: 84, marginBottom: spacing.xl },
  sub: { fontSize: 15, color: colors.textMuted, marginTop: 6, marginBottom: spacing.xl, lineHeight: 21 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, height: 54 },
  prefix: { paddingHorizontal: 14, fontSize: 16, fontWeight: '700', color: colors.text, borderRightWidth: 1, borderRightColor: colors.border },
  phoneInput: { flex: 1, fontSize: 18, paddingHorizontal: 14, color: colors.text },
  referral: {
    marginTop: spacing.md,
    height: 50,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
  },
  link: { color: colors.primary, fontWeight: '800', fontSize: 14, marginTop: spacing.md },
  terms: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg, lineHeight: 17 },
  otpBoxes: { flexDirection: 'row', justifyContent: 'space-between' },
  otpBox: { width: 48, height: 56, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  otpBoxActive: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primaryTint },
  otpDigit: { fontSize: 22, fontWeight: '800', color: colors.text },
  hiddenInput: { position: 'absolute', opacity: 0, height: 1, width: 1 },
  resendRow: { alignItems: 'center', marginTop: spacing.md },
});
