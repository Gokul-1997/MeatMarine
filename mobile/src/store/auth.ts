import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import type { User } from '@/lib/types';

const KEY_ACCESS = 'mm.accessToken';
const KEY_REFRESH = 'mm.refreshToken';
const KEY_USER = 'mm.user';

interface AuthState {
  hydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  hydrate: () => Promise<void>;
  setSession: (s: { accessToken: string; refreshToken: string; user: User }) => Promise<void>;
  setUser: (user: User) => void;
  clear: () => Promise<void>;
}

/** Tokens live in the device keychain / keystore (expo-secure-store), never in AsyncStorage. */
export const useAuth = create<AuthState>((set) => ({
  hydrated: false,
  accessToken: null,
  refreshToken: null,
  user: null,

  hydrate: async () => {
    try {
      const [accessToken, refreshToken, userJson] = await Promise.all([
        SecureStore.getItemAsync(KEY_ACCESS),
        SecureStore.getItemAsync(KEY_REFRESH),
        SecureStore.getItemAsync(KEY_USER),
      ]);
      set({ accessToken, refreshToken, user: userJson ? (JSON.parse(userJson) as User) : null, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  setSession: async ({ accessToken, refreshToken, user }) => {
    set({ accessToken, refreshToken, user });
    await Promise.all([
      SecureStore.setItemAsync(KEY_ACCESS, accessToken),
      SecureStore.setItemAsync(KEY_REFRESH, refreshToken),
      SecureStore.setItemAsync(KEY_USER, JSON.stringify(user)),
    ]);
  },

  setUser: (user) => {
    set({ user });
    void SecureStore.setItemAsync(KEY_USER, JSON.stringify(user));
  },

  clear: async () => {
    set({ accessToken: null, refreshToken: null, user: null });
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_ACCESS),
      SecureStore.deleteItemAsync(KEY_REFRESH),
      SecureStore.deleteItemAsync(KEY_USER),
    ]);
  },
}));

export const useIsLoggedIn = () => useAuth((s) => !!s.refreshToken);
