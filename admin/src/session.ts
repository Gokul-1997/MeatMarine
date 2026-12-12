import { useSyncExternalStore } from 'react';
import type { StaffUser } from './types';

/** Login kept in this browser. The refresh token lasts 30 days and renews itself while the panel is used. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  user: StaffUser;
}

const KEY = 'mm-admin-session';
const listeners = new Set<() => void>();
let lastRaw: string | null = null;
let lastValue: Session | null = null;

/** Always reads localStorage, so a token renewed in another tab is seen at once. */
export function getSession(): Session | null {
  const raw = localStorage.getItem(KEY);
  if (raw !== lastRaw) {
    lastRaw = raw;
    try {
      lastValue = raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      lastValue = null;
    }
  }
  return lastValue;
}

function emit() {
  for (const l of listeners) l();
}

export function setSession(session: Session) {
  localStorage.setItem(KEY, JSON.stringify(session));
  emit();
}

/** Why the last session ended, shown once on the login screen. */
let endReason: string | null = null;

export function clearSession(reason?: string) {
  if (reason) endReason = reason;
  localStorage.removeItem(KEY);
  emit();
}

export function takeEndReason() {
  const r = endReason;
  endReason = null;
  return r;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}

export const isStaff = (role: string) => role === 'ADMIN' || role === 'STORE_MANAGER';
