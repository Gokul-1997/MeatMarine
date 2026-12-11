import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Registers for Expo push notifications and saves the token on the server.
 * Requires a development / production build on Android (Expo Go no longer supports remote push)
 * and an EAS projectId (run `npx eas-cli@latest init`).
 */
export async function registerForPush() {
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('orders', {
        name: 'Order updates',
        // eslint-disable-next-line import/namespace -- exported via `export *`; the lint resolver misses it
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#E5322D',
      });
    }
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return;

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return; // not configured yet – in-app notifications still work

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api('/users/me/push-token', { method: 'PUT', body: { token } });
  } catch {
    // push is best-effort; never block the app
  }
}
