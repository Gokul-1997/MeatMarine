import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { AddToCartSheet } from '@/components/AddToCartSheet';
import { colors } from '@/constants/theme';
import { openDeeplink } from '@/lib/deeplink';
import { registerForPush } from '@/lib/push';
import { queryClient } from '@/lib/queries';
import { revalidateSavedStore } from '@/lib/store-check';
import { useAuth, useIsLoggedIn } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useLocationStore } from '@/store/location';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function useAppReady() {
  const authHydrated = useAuth((s) => s.hydrated);
  const [storesHydrated, setStoresHydrated] = useState(
    () => useLocationStore.persist.hasHydrated() && useCart.persist.hasHydrated(),
  );

  useEffect(() => {
    void useAuth.getState().hydrate();
    const check = () => setStoresHydrated(useLocationStore.persist.hasHydrated() && useCart.persist.hasHydrated());
    const unsubs = [useLocationStore.persist.onFinishHydration(check), useCart.persist.onFinishHydration(check)];
    check();
    return () => unsubs.forEach((u) => u());
  }, []);

  return authHydrated && storesHydrated;
}

export default function RootLayout() {
  const ready = useAppReady();
  const loggedIn = useIsLoggedIn();

  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync().catch(() => undefined);
    void revalidateSavedStore();
  }, [ready]);

  useEffect(() => {
    if (ready && loggedIn) void registerForPush();
  }, [ready, loggedIn]);

  // Stock, prices and slots change during the day: refetch stale data when the app returns to the
  // foreground, and pause polling (live order status) while it is in the background
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'));
    return () => sub.remove();
  }, []);

  // Open the right screen when a push notification is tapped
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string> | undefined;
      if (data?.type === 'order' && data.orderId) openDeeplink(`order/${data.orderId}`);
      else if (data?.type === 'product' && data.slug) openDeeplink(`product/${data.slug}`);
    });
    return () => sub.remove();
  }, []);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.surface },
          contentStyle: { backgroundColor: colors.background },
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="location" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="login" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="product/[slug]" options={{ title: '' }} />
        <Stack.Screen name="category/[slug]" options={{ title: '' }} />
        <Stack.Screen name="order/[id]" options={{ title: 'Order details' }} />
        <Stack.Screen name="payment" options={{ title: 'Secure payment', presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="addresses/index" options={{ title: 'My addresses' }} />
        <Stack.Screen name="addresses/edit" options={{ title: 'Add address' }} />
        <Stack.Screen name="offers" options={{ title: 'Offers & coupons' }} />
        <Stack.Screen name="wallet" options={{ title: 'Meat Marine wallet' }} />
        <Stack.Screen name="referral" options={{ title: 'Refer & earn' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="profile" options={{ title: 'Edit profile' }} />
        <Stack.Screen name="fair-weight" options={{ title: 'Fair Weight Guarantee' }} />
      </Stack>
      <AddToCartSheet />
    </QueryClientProvider>
  );
}
