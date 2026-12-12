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
  /** false: send no login (OTP screens) */
  auth?: boolean;
}

export async function api<T>(path: string, { method, body, auth = true }: Options = {}): Promise<T> {
  const send = () => {
    const token = auth ? getSession()?.accessToken : undefined;
    return fetch(BASE + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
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
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? `Something went wrong (${res.status}). Please try again.`, e?.details);
  }
  return data as T;
}

/** Query string from the defined values only. */
export function qs(params: Record<string, string | number | undefined | null | false>) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '');
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()}` : '';
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');
