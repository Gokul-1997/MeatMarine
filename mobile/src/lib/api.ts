import { API_URL } from './config';
import { useAuth } from '@/store/auth';
import type { User } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** attach the access token when available (default true) */
  auth?: boolean;
}

/** A request that takes longer than this is given up, so screens never spin forever on a bad connection. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Messages for errors that come without a readable message from the server (proxy pages, outages). */
function fallbackMessage(status: number) {
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status >= 500) return 'Our server is having a problem right now. Please try again in a minute.';
  if (status === 404) return 'We could not find what you were looking for.';
  return 'Something went wrong. Please try again.';
}

/** fetch with a time limit */
async function fetchWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) throw new ApiError(0, 'TIMEOUT', 'This is taking too long. Please check your internet connection and try again.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

let refreshPromise: Promise<boolean> | null = null;

/** Exchanges the refresh token for a new pair. Concurrent 401s share one refresh call. */
async function refreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const { refreshToken, setSession, clear } = useAuth.getState();
    if (!refreshToken) return false;
    try {
      const res = await fetchWithTimeout(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401) await clear();
        return false;
      }
      const data = (await res.json()) as { accessToken: string; refreshToken: string; user: User };
      await setSession(data);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshPromise = null), 0);
    }
  })();
  return refreshPromise;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = opts;

  const send = () => {
    const token = auth ? useAuth.getState().accessToken : null;
    return fetchWithTimeout(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && useAuth.getState().refreshToken) {
      if (await refreshSession()) res = await send();
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'NETWORK', 'Unable to reach Meat Marine. Please check your internet connection.');
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'ERROR', err?.message || fallbackMessage(res.status), err?.details);
  }
  return json as T;
}

export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.';
