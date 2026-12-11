import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API base URL resolution:
 * 1. EXPO_PUBLIC_API_URL (set in .env / EAS build profile) – use this for staging & production
 * 2. expo.extra.apiUrl in app.json
 * 3. In development: the machine running Metro (works on a physical phone on the same Wi-Fi)
 */
function resolveBaseUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  const extra = Constants.expoConfig?.extra as { apiUrl?: string } | undefined;
  if (extra?.apiUrl) return extra.apiUrl.replace(/\/$/, '');

  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.10:8081"
  const host = hostUri?.split(':')[0];
  if (host) return `http://${host}:4000`;

  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

export const API_BASE_URL = resolveBaseUrl();
export const API_URL = `${API_BASE_URL}/api/v1`;

// Customer-care numbers shown in Account → Help & support (set them in mobile/.env)
export const SUPPORT_PHONE = process.env.EXPO_PUBLIC_SUPPORT_PHONE || '+919000000000';
export const SUPPORT_WHATSAPP = (process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP || '919000000000').replace(/\D/g, '');
