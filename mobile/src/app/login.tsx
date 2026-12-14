import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Ionicons, type IconName } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, ApiError, errorMessage } from '@/lib/api';
import { queryClient } from '@/lib/queries';
import type { User } from '@/lib/types';
import { useAuth } from '@/store/auth';

type Step = 'phone' | 'otp' | 'name';

/** Close the login modal; if it was opened directly (deep link), go home instead. */
const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  // On iPhone this screen is a sheet that starts below the status bar; on Android it fills the screen.
  const topInset = Platform.OS === 'ios' ? 0 : insets.top;
  const focused = useIsFocused();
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
  const [lastRequestedPhone, setLastRequestedPhone] = useState('');
  // Testing only: the server sends the code back when OTP_ON_SCREEN=yes (never for staff numbers).
  const [testCode, setTestCode] = useState<{ phone: string; code: string } | null>(null);
  const otpRef = useRef<TextInputInstance>(null);
  const requestInFlight = useRef(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step !== 'otp' || loading) return;
    const t = setTimeout(() => otpRef.current?.focus(), 300);
    return () => clearTimeout(t);
  }, [step, loading]);

  const validPhone = /^[6-9]\d{9}$/.test(phone);
  const waitingForCode = phone === lastRequestedPhone && resendIn > 0;
  const shownTestCode = testCode && testCode.phone === phone ? testCode.code : null;

  function dismiss() {
    if (!requestInFlight.current) close();
  }

  async function sendOtp() {
    if (!validPhone || requestInFlight.current) return;
    if (waitingForCode) {
      setStep('otp');
      return;
    }
    requestInFlight.current = true;
    setLoading(true);
    try {
      const res = await api<{ resendAfterSeconds: number; testCode?: string }>('/auth/otp/send', { method: 'POST', auth: false, body: { phone } });
      setLastRequestedPhone(phone);
      setTestCode(res.testCode ? { phone, code: res.testCode } : null);
      setStep('otp');
      setCode(res.testCode ?? '');
      setResendIn(res.resendAfterSeconds);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'OTP_COOLDOWN' && e.details && typeof e.details === 'object') {
        const retry = 'retryAfterSeconds' in e.details ? e.details.retryAfterSeconds : undefined;
        if (typeof retry === 'number' && Number.isFinite(retry) && retry > 0) {
          setLastRequestedPhone(phone);
          setResendIn(Math.ceil(retry));
          setStep('otp');
        }
      }
      Alert.alert('Could not send OTP', errorMessage(e));
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }

  async function verify(otp = code) {
    if (!/^\d{6}$/.test(otp) || requestInFlight.current) return;
    requestInFlight.current = true;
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
      const left =
        e instanceof ApiError && e.code === 'OTP_INVALID' && e.details && typeof e.details === 'object' && 'attemptsLeft' in e.details
          ? Number(e.details.attemptsLeft)
          : null;
      const tries = left !== null && Number.isFinite(left) && left > 0 ? ` ${left} ${left === 1 ? 'try' : 'tries'} left.` : '';
      Alert.alert('Verification failed', `${errorMessage(e)}${tries ? '.' : ''}${tries}`);
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  }

  async function saveName() {
    if (requestInFlight.current) return;
    if (name.trim().length < 2) return close();
    requestInFlight.current = true;
    setLoading(true);
    try {
      const res = await api<{ user: User }>('/users/me', { method: 'PATCH', body: { name: name.trim() } });
      setUser(res.user);
    } catch {
      /* name is optional – don't block */
    } finally {
      requestInFlight.current = false;
      setLoading(false);
      close();
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary }}>
      {focused ? <StatusBar style="light" /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false}>
          {/* Brand header – kept short so the form stays above the keyboard */}
          <View style={[styles.hero, { paddingTop: topInset + 18 }]}>
            <View style={[styles.glow, { width: 240, height: 240, top: -110, right: -60 }]} />
            <View style={[styles.glow, { width: 150, height: 150, bottom: -50, left: -50 }]} />
            <View style={styles.brandRow}>
              <View style={styles.emblemRing}>
                <Image source={require('@/assets/images/emblem.png')} style={styles.emblem} contentFit="contain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.brandName}>Meat Marine</Text>
                <Text style={styles.tagline}>Fresh fish & meat, cleaned your way</Text>
              </View>
              {step !== 'name' && (
                <Pressable disabled={loading} onPress={dismiss} hitSlop={10} style={styles.topBtn} accessibilityRole="button" accessibilityLabel="Close">
                  <Ionicons name="close" size={22} color="#fff" />
                </Pressable>
              )}
            </View>
            <View style={styles.perks}>
              <Perk icon="water-outline" label="Fresh every day" />
              <Perk icon="cut-outline" label="Cut your way" />
              <Perk icon="shield-checkmark-outline" label="Fair weight" />
            </View>
          </View>

          {/* Form */}
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
            {step === 'phone' && (
              <>
                <Text style={styles.heading}>Login or sign up</Text>
                <Text style={styles.sub}>Enter your mobile number. We&apos;ll send you a one-time password (OTP).</Text>
                <View style={styles.phoneRow}>
                  <Text style={styles.prefix}>🇮🇳 +91</Text>
                  <TextInput
                    value={phone}
                    onChangeText={(t) => {
                      if (!requestInFlight.current) setPhone(t.replace(/\D/g, '').slice(-10));
                    }}
                    editable={!loading}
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
                    editable={!loading}
                    onChangeText={(t) => setReferral(t.toUpperCase())}
                    placeholder="Referral code (optional)"
                    placeholderTextColor={colors.textFaint}
                    autoCapitalize="characters"
                    style={styles.input}
                  />
                ) : (
                  <Pressable disabled={loading} onPress={() => setShowReferral(true)} style={styles.linkRow}>
                    <Ionicons name="gift-outline" size={16} color={colors.primary} />
                    <Text style={styles.link}>Have a referral code?</Text>
                  </Pressable>
                )}
                <Button title={waitingForCode ? 'Enter OTP' : 'Get OTP'} size="lg" loading={loading} disabled={!validPhone} onPress={sendOtp} style={{ marginTop: spacing.xl }} />
                <Text style={styles.terms}>By continuing you agree to our Terms of Service & Privacy Policy.</Text>
              </>
            )}

            {step === 'otp' && (
              <>
                <Text style={styles.heading}>Verify your number</Text>
                <Text style={styles.sub}>
                  Enter the 6 digit OTP sent to <Text style={{ fontWeight: '700', color: colors.text }}>+91 {phone}</Text>
                  {'  '}
                  <Text
                    style={styles.inlineLink}
                    accessibilityRole="button"
                    accessibilityLabel="Change number"
                    onPress={() => {
                      if (!loading && !requestInFlight.current) setStep('phone');
                    }}>
                    Change
                  </Text>
                  {'\n'}Use the latest code. It is valid for 5 minutes.
                </Text>
                {shownTestCode ? (
                  <View style={styles.testBox}>
                    <View style={styles.testIcon}>
                      <Ionicons name="flask-outline" size={18} color="#7A5A00" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.testTitle}>Test mode · your code</Text>
                      <Text style={styles.testCode}>{shownTestCode}</Text>
                      <Text style={styles.testNote}>Shown only while the app is being tested.</Text>
                    </View>
                    <Pressable
                      disabled={loading}
                      onPress={() => {
                        setCode(shownTestCode);
                        void verify(shownTestCode);
                      }}
                      style={styles.testUse}
                      accessibilityRole="button"
                      accessibilityLabel="Use this code">
                      <Text style={styles.testUseText}>Use</Text>
                    </Pressable>
                  </View>
                ) : null}
                <Pressable disabled={loading} onPress={() => otpRef.current?.focus()} style={styles.otpBoxes} accessibilityLabel="OTP">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <View key={i} style={[styles.otpBox, !!code[i] && styles.otpBoxFilled, code.length === i && styles.otpBoxActive]}>
                      <Text style={styles.otpDigit}>{code[i] ?? ''}</Text>
                    </View>
                  ))}
                </Pressable>
                {/* hidden input drives the boxes; supports SMS autofill */}
                <TextInput
                  ref={otpRef}
                  testID="otp-input"
                  value={code}
                  editable={!loading}
                  onChangeText={(t) => {
                    if (requestInFlight.current) return;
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
                    <Text style={styles.resendWait}>
                      Resend OTP in <Text style={{ fontWeight: '700', color: colors.text }}>{resendIn}s</Text>
                    </Text>
                  ) : (
                    <Pressable disabled={loading} onPress={sendOtp} style={styles.linkRow} accessibilityRole="button">
                      <Ionicons name="refresh" size={16} color={colors.primary} />
                      <Text style={styles.link}>Resend OTP</Text>
                    </Pressable>
                  )}
                </View>
              </>
            )}

            {step === 'name' && (
              <>
                <Text style={styles.heading}>Welcome to Meat Marine! 🎉</Text>
                <Text style={styles.sub}>What should we call you?</Text>
                <TextInput
                  value={name}
                  editable={!loading}
                  onChangeText={setName}
                  placeholder="Your name"
                  placeholderTextColor={colors.textFaint}
                  autoFocus
                  autoComplete="name"
                  textContentType="name"
                  style={[styles.input, { marginTop: 0 }]}
                  onSubmitEditing={saveName}
                />
                <Button title="Continue" size="lg" loading={loading} onPress={saveName} style={{ marginTop: spacing.xl }} />
                <Pressable disabled={loading} onPress={dismiss} style={{ marginTop: spacing.lg, alignSelf: 'center' }} accessibilityRole="button">
                  <Text style={styles.link}>Skip for now</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Perk({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.perk}>
      <Ionicons name={icon} size={15} color="#fff" />
      <Text style={styles.perkText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.primary, paddingHorizontal: spacing.lg, paddingBottom: 42, overflow: 'hidden' },
  glow: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.07)' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  emblemRing: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  emblem: { width: 52, height: 52 },
  brandName: { color: '#fff', fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  tagline: { color: 'rgba(255,255,255,0.9)', fontSize: 13.5, marginTop: 2 },
  perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5 },
  perkText: { color: '#fff', fontSize: 12, fontWeight: '600' },

  sheet: { flexGrow: 1, backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -24, padding: spacing.xl, paddingTop: 24 },
  heading: { fontSize: 21, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  sub: { fontSize: 14.5, color: colors.textMuted, marginTop: 5, marginBottom: spacing.lg, lineHeight: 21 },
  inlineLink: { color: colors.primary, fontWeight: '700' },
  phoneRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, height: 56 },
  prefix: { paddingHorizontal: 14, fontSize: 16, fontWeight: '700', color: colors.text, borderRightWidth: 1, borderRightColor: colors.border },
  phoneInput: { flex: 1, fontSize: 18, paddingHorizontal: 14, color: colors.text, letterSpacing: 0.5 },
  input: {
    marginTop: spacing.md,
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
  },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  terms: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg, lineHeight: 17 },

  testBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.yellowSoft,
    borderWidth: 1,
    borderColor: '#F0D27A',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  testIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#FFE89A', alignItems: 'center', justifyContent: 'center' },
  testTitle: { fontSize: 12.5, fontWeight: '700', color: '#7A5A00' },
  testCode: { fontSize: 24, fontWeight: '700', color: colors.text, letterSpacing: 4, marginTop: 1 },
  testNote: { fontSize: 12, color: '#7A5A00', marginTop: 1 },
  testUse: { backgroundColor: colors.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 9 },
  testUseText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  otpBoxes: { flexDirection: 'row', justifyContent: 'space-between' },
  otpBox: { width: 48, height: 58, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  otpBoxFilled: { borderColor: colors.text },
  otpBoxActive: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primaryTint },
  otpDigit: { fontSize: 22, fontWeight: '700', color: colors.text },
  hiddenInput: { position: 'absolute', opacity: 0, height: 1, width: 1 },
  resendRow: { alignItems: 'center', marginTop: spacing.lg },
  resendWait: { fontSize: 14, color: colors.textMuted },
});
