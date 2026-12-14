import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { api, ApiError, errorMessage, REQUEST_TIMEOUT_MS } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useAuth } from '@/store/auth';

type FetchArgs = [string, RequestInit];
const fetchMock = jest.fn<(...args: FetchArgs) => Promise<Response>>();

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

const user = { id: 'u1', phone: '9876500001', name: 'Test', email: null, role: 'CUSTOMER', referralCode: 'ABC', walletBalance: 0 };

beforeEach(async () => {
  // let a previous test's shared refresh call finish resetting (it clears on the next tick)
  await new Promise((resolve) => setTimeout(resolve, 0));
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  useAuth.setState({ accessToken: null, refreshToken: null, user: null });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('successful calls', () => {
  test('GET returns the JSON body and sends no token for guests', async () => {
    fetchMock.mockReturnValueOnce(json(200, { ok: true }));
    await expect(api('/catalog/home')).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_URL}/catalog/home`);
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  test('POST sends JSON and the login token', async () => {
    useAuth.setState({ accessToken: 'access-1' });
    fetchMock.mockReturnValueOnce(json(201, { id: 'o1' }));
    await api('/orders', { method: 'POST', body: { a: 1 } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer access-1', 'Content-Type': 'application/json' });
  });

  test('auth: false never sends the token', async () => {
    useAuth.setState({ accessToken: 'access-1' });
    fetchMock.mockReturnValueOnce(json(200, {}));
    await api('/auth/otp/send', { method: 'POST', body: {}, auth: false });
    expect((fetchMock.mock.calls[0][1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe('errors', () => {
  test('the server error code and message reach the screen', async () => {
    fetchMock.mockReturnValueOnce(json(400, { error: { code: 'OTP_INVALID', message: 'Incorrect OTP', details: { attemptsLeft: 4 } } }));
    const err = await api('/auth/otp/verify', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'OTP_INVALID', message: 'Incorrect OTP', details: { attemptsLeft: 4 } });
  });

  test('an outage page without JSON gets a friendly message', async () => {
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('<html>502 Bad Gateway</html>', { status: 502 })));
    await expect(api('/catalog/home')).rejects.toMatchObject({ status: 502, message: 'Our server is having a problem right now. Please try again in a minute.' });
  });

  test('no internet gives a clear message', async () => {
    fetchMock.mockReturnValueOnce(Promise.reject(new TypeError('Network request failed')));
    await expect(api('/catalog/home')).rejects.toMatchObject({ code: 'NETWORK', message: 'Unable to reach Meat Marine. Please check your internet connection.' });
  });

  test('a request that hangs is given up after the time limit', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const pending = api('/catalog/home').catch((e: unknown) => e);
    jest.advanceTimersByTime(REQUEST_TIMEOUT_MS + 1);
    await expect(pending).resolves.toMatchObject({ code: 'TIMEOUT' });
  });

  test('errorMessage never shows an empty message', () => {
    expect(errorMessage(new ApiError(400, 'X', 'Shown'))).toBe('Shown');
    expect(errorMessage(new Error(''))).toBe('Something went wrong. Please try again.');
    expect(errorMessage('weird')).toBe('Something went wrong. Please try again.');
  });
});

describe('expired sessions', () => {
  test('a 401 refreshes the session once and repeats the call', async () => {
    useAuth.setState({ accessToken: 'old', refreshToken: 'refresh-1', user });
    fetchMock
      .mockReturnValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Session expired' } }))
      .mockReturnValueOnce(json(200, { accessToken: 'new', refreshToken: 'refresh-2', user }))
      .mockReturnValueOnce(json(200, { orders: [] }));
    await expect(api('/orders')).resolves.toEqual({ orders: [] });
    expect(fetchMock.mock.calls[1][0]).toBe(`${API_URL}/auth/refresh`);
    expect((fetchMock.mock.calls[2][1].headers as Record<string, string>).Authorization).toBe('Bearer new');
    expect(useAuth.getState().refreshToken).toBe('refresh-2');
  });

  test('a refused refresh logs the user out and reports the original error', async () => {
    useAuth.setState({ accessToken: 'old', refreshToken: 'refresh-1', user });
    fetchMock
      .mockReturnValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Session expired, please login again' } }))
      .mockReturnValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Session expired' } }));
    await expect(api('/orders')).rejects.toMatchObject({ status: 401, message: 'Session expired, please login again' });
    expect(useAuth.getState().accessToken).toBeNull();
  });

  test('guests are not sent to refresh', async () => {
    fetchMock.mockReturnValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'Please login to continue' } }));
    await expect(api('/orders')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
