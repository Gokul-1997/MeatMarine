import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * The app settings live in app.json. This file only adds build settings that depend on the server
 * address (EXPO_PUBLIC_API_URL from mobile/.env or the EAS build profile).
 *
 * Android release builds block plain-http traffic. While the API is reached by IP over http
 * (before the domain and HTTPS are ready), the app must allow it. With an https:// API it stays blocked.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
  return {
    ...config,
    name: config.name ?? 'Meat Marine',
    slug: config.slug ?? 'meat-marine',
    plugins: [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: apiUrl.startsWith('http://') } }],
    ],
  };
};
