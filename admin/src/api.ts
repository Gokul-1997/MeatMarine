import { clearSession, getSession, setSession } from './session';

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

/** Same address as the panel: the API serves it (or the dev server forwards /api). */
const BASE = '/api/v1';

const offline = () => new ApiError(0, 'NETWORK', 'Cannot reach the server. Check the internet connection and try again.');

type RefreshResult = 'ok' | 'expired' | 'offline';
let refreshing: Promise<RefreshResult> | null = null;

/** Gets a new access token with the refresh token. Several requests failing together share one refresh. */
function refresh(): Promise<RefreshResult> {
  refreshing ??= (async (): Promise<RefreshResult> => {
    const used = getSession()?.refreshToken;
    if (!used) return 'expired';
    let res: Response;
    try {
      res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: used }),
      });
    } catch {
      return 'offline';
    }
    if (res.ok) {
      const data = await res.json();
      setSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
      return 'ok';
    }
    // another tab may have renewed the same token a moment earlier
    const now = getSession()?.refreshToken;
    if (now && now !== used) return 'ok';
    return res.status === 401 || res.status === 403 ? 'expired' : 'offline';
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** a file sent as it is (photo uploads), instead of a JSON body */
  raw?: Blob;
  /** false: send no login (OTP screens) */
  auth?: boolean;
}

/** What to say when the server (or nginx in front of it) answers without its own message. */
function fallbackMessage(status: number) {
  if (status === 413) return 'This file is too big to upload.';
  if (status === 429) return 'Too many tries. Please wait a minute and try again.';
  if (status === 502 || status === 503 || status === 504) return 'The server is not answering right now. Please try again in a minute.';
  return `Something went wrong (${status}). Please try again.`;
}

export async function api<T>(path: string, { method, body, raw, auth = true }: Options = {}): Promise<T> {
  const send = () => {
    const token = auth ? getSession()?.accessToken : undefined;
    const hasBody = body !== undefined || raw !== undefined;
    return fetch(BASE + path, {
      method: method ?? (hasBody ? 'POST' : 'GET'),
      headers: {
        ...(raw ? { 'Content-Type': raw.type || 'application/octet-stream' } : body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && getSession()) {
      const r = await refresh();
      if (r === 'offline') throw offline();
      if (r === 'expired') {
        clearSession('Your login has expired. Please log in again.');
        throw new ApiError(401, 'SESSION_EXPIRED', 'Please log in again.');
      }
      res = await send();
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw offline();
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    if (res.status === 401 && auth) clearSession('Please log in again.');
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? fallbackMessage(res.status), e?.details);
  }
  return data as T;
}

/** Query string from the defined values only. */
export function qs(params: Record<string, string | number | undefined | null | false>) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '');
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()}` : '';
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');
