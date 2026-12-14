/**
 * The login screen end to end (server calls are faked): good paths and every way it can go wrong.
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ApiError } from '@/lib/api';

const mockApi = jest.fn<(path: string, opts?: { method?: string; body?: Record<string, unknown> }) => Promise<unknown>>();
const mockBack = jest.fn();
const mockReplace = jest.fn();

jest.mock('@/lib/api', () => {
  const actual = jest.requireActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => mockApi(path, opts) };
});
jest.mock('@/lib/queries', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('expo-router', () => ({
  router: { back: () => mockBack(), replace: (to: string) => mockReplace(to), canGoBack: () => true },
  useIsFocused: () => true,
}));

import LoginScreen from '@/app/login';
import { useAuth } from '@/store/auth';

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

const newUser = { id: 'u1', phone: '9876500001', name: null, email: null, role: 'CUSTOMER', referralCode: 'ABC', walletBalance: 0 };
const session = (overrides: Record<string, unknown> = {}) => ({ accessToken: 'a', refreshToken: 'r', user: newUser, isNewUser: true, ...overrides });

/** Fake server: answers by path. */
function server(handlers: Record<string, (body?: Record<string, unknown>) => unknown>) {
  mockApi.mockImplementation(async (path, opts) => {
    const handler = handlers[path];
    if (!handler) throw new Error(`unexpected call ${path}`);
    return handler(opts?.body);
  });
}

const phoneInput = () => screen.getByPlaceholderText('10 digit mobile number');
const getOtp = () => screen.getByRole('button', { name: /Get OTP|Enter OTP/ });

async function typePhoneAndSend(phone = '9876500001') {
  await fireEvent.changeText(phoneInput(), phone);
  await fireEvent.press(getOtp());
}

beforeEach(() => {
  mockApi.mockReset();
  mockBack.mockReset();
  mockReplace.mockReset();
  alert.mockClear();
  useAuth.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('phone number', () => {
  test('Get OTP stays off until the number is a valid Indian mobile number', async () => {
    await render(<LoginScreen />);
    expect(getOtp()).toBeDisabled();
    await fireEvent.changeText(phoneInput(), '5876500001');
    expect(getOtp()).toBeDisabled();
    await fireEvent.changeText(phoneInput(), '98765');
    expect(getOtp()).toBeDisabled();
    await fireEvent.changeText(phoneInput(), '+91 98765-00001');
    expect(phoneInput().props.value).toBe('9876500001');
    expect(getOtp()).toBeEnabled();
  });

  test('pressing Get OTP twice sends only one SMS', async () => {
    let finish: (v: unknown) => void = () => undefined;
    mockApi.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await render(<LoginScreen />);
    await fireEvent.changeText(phoneInput(), '9876500001');
    await fireEvent.press(getOtp());
    await fireEvent.press(getOtp());
    expect(mockApi).toHaveBeenCalledTimes(1);
    finish({ resendAfterSeconds: 30 });
    await screen.findByText('Verify your number');
  });

  test('no internet: the reason is shown and the customer stays on the number', async () => {
    server({
      '/auth/otp/send': () => {
        throw new ApiError(0, 'NETWORK', 'Unable to reach Meat Marine. Please check your internet connection.');
      },
    });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not send OTP', 'Unable to reach Meat Marine. Please check your internet connection.'));
    expect(screen.getByText('Login or sign up')).toBeOnTheScreen();
  });

  test('asked again too soon: goes to the code screen with the wait time', async () => {
    server({
      '/auth/otp/send': () => {
        throw new ApiError(429, 'OTP_COOLDOWN', 'Please wait 20s before requesting a new OTP', { retryAfterSeconds: 20 });
      },
    });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await screen.findByText('Verify your number');
    expect(alert).toHaveBeenCalledWith('Could not send OTP', 'Please wait 20s before requesting a new OTP');
    expect(screen.getByText(/Resend OTP in/)).toBeOnTheScreen();
  });
});

describe('code', () => {
  test('a new customer: code → name → back to shopping', async () => {
    const verify = jest.fn((body?: Record<string, unknown>) => session());
    const saveName = jest.fn((body?: Record<string, unknown>) => ({ user: { ...newUser, name: body?.name } }));
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30 }), '/auth/otp/verify': verify, '/users/me': saveName });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await screen.findByText('Verify your number');
    expect(screen.queryByText(/Test mode/)).toBeNull();

    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    await screen.findByText(/Welcome to Meat Marine/);
    expect(verify).toHaveBeenCalledWith({ phone: '9876500001', code: '123456', referralCode: undefined });
    expect(useAuth.getState().accessToken).toBe('a');

    await fireEvent.changeText(screen.getByPlaceholderText('Your name'), 'Asha');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(saveName).toHaveBeenCalledWith({ name: 'Asha' });
    expect(useAuth.getState().user?.name).toBe('Asha');
  });

  test('a returning customer goes straight back', async () => {
    server({
      '/auth/otp/send': () => ({ resendAfterSeconds: 30 }),
      '/auth/otp/verify': () => session({ isNewUser: false, user: { ...newUser, name: 'Asha' } }),
    });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  test('a wrong code: told why, boxes cleared, can try again', async () => {
    let attempts = 0;
    server({
      '/auth/otp/send': () => ({ resendAfterSeconds: 30 }),
      '/auth/otp/verify': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError(400, 'OTP_INVALID', 'Incorrect OTP', { attemptsLeft: 4 });
        return session({ isNewUser: false, user: { ...newUser, name: 'Asha' } });
      },
    });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    const input = await screen.findByTestId('otp-input');
    await fireEvent.changeText(input, '111111');
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Verification failed', 'Incorrect OTP. 4 tries left.'));
    expect(screen.getByTestId('otp-input').props.value).toBe('');
    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  test('letters and extra digits are ignored in the code', async () => {
    const verify = jest.fn<(body?: Record<string, unknown>) => unknown>(() => session({ isNewUser: false, user: { ...newUser, name: 'Asha' } }));
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30 }), '/auth/otp/verify': verify });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '12a3');
    expect(screen.getByTestId('otp-input').props.value).toBe('123');
    expect(screen.getByRole('button', { name: 'Verify & continue' })).toBeDisabled();
    expect(verify).not.toHaveBeenCalled();
  });

  test('test mode: the code is shown, filled in, and one tap logs in', async () => {
    const verify = jest.fn<(body?: Record<string, unknown>) => unknown>(() => session({ isNewUser: false, user: { ...newUser, name: 'Asha' } }));
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30, testCode: '483920' }), '/auth/otp/verify': verify });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    expect(await screen.findByText('483920')).toBeOnTheScreen();
    expect(screen.getByTestId('otp-input').props.value).toBe('483920');
    await fireEvent.press(screen.getByRole('button', { name: 'Use this code' }));
    await waitFor(() => expect(verify).toHaveBeenCalledWith({ phone: '9876500001', code: '483920', referralCode: undefined }));
  });

  test('changing the number hides the old test code', async () => {
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30, testCode: '483920' }) });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await screen.findByText('483920');
    await fireEvent.press(screen.getByLabelText('Change number'));
    await fireEvent.changeText(phoneInput(), '9876500002');
    expect(screen.queryByText('483920')).toBeNull();
  });

  test('a referral code is sent in capitals', async () => {
    const verify = jest.fn<(body?: Record<string, unknown>) => unknown>(() => session());
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30 }), '/auth/otp/verify': verify, '/users/me': () => ({ user: newUser }) });
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByText('Have a referral code?'));
    await fireEvent.changeText(screen.getByPlaceholderText('Referral code (optional)'), 'abc12');
    await typePhoneAndSend();
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await waitFor(() => expect(verify).toHaveBeenCalledWith({ phone: '9876500001', code: '123456', referralCode: 'ABC12' }));
  });

  test('skipping the name still finishes the login', async () => {
    const saveName = jest.fn();
    server({ '/auth/otp/send': () => ({ resendAfterSeconds: 30 }), '/auth/otp/verify': () => session(), '/users/me': saveName });
    await render(<LoginScreen />);
    await typePhoneAndSend();
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await fireEvent.press(await screen.findByText('Skip for now'));
    expect(mockBack).toHaveBeenCalled();
    expect(saveName).not.toHaveBeenCalled();
  });
});
