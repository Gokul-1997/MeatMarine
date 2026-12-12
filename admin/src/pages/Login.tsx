import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, errorText } from '../api';
import { Button, Field } from '../components/ui';
import { setSession, takeEndReason, type Session } from '../session';
import { unlockSound } from '../sound';
import emblem from '../assets/emblem.png';

const cleanPhone = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '').slice(0, 10);

export function Login() {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => takeEndReason());
  const [wait, setWait] = useState(0);
  const [lastRequestedPhone, setLastRequestedPhone] = useState('');
  const requestInFlight = useRef(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const waitingForCode = phone === lastRequestedPhone && wait > 0;

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    if (requestInFlight.current) return;
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter a 10 digit mobile number.');
      return;
    }
    if (waitingForCode) {
      setStep('code');
      setError(null);
      return;
    }
    requestInFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ resendAfterSeconds: number }>('/auth/otp/send', { body: { phone }, auth: false });
      setLastRequestedPhone(phone);
      setStep('code');
      setCode('');
      setWait(r.resendAfterSeconds ?? 30);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'OTP_COOLDOWN' && err.details && typeof err.details === 'object') {
        const retry = 'retryAfterSeconds' in err.details ? err.details.retryAfterSeconds : undefined;
        if (typeof retry === 'number' && Number.isFinite(retry) && retry > 0) {
          setLastRequestedPhone(phone);
          setWait(Math.ceil(retry));
          setStep('code');
        }
      }
      setError(errorText(err));
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  async function logIn(e: FormEvent) {
    e.preventDefault();
    if (requestInFlight.current) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6 digit code.');
      return;
    }
    requestInFlight.current = true;
    unlockSound();
    setBusy(true);
    setError(null);
    try {
      const r = await api<Session>('/auth/otp/verify', { body: { phone, code, staffOnly: true }, auth: false });
      setSession({ accessToken: r.accessToken, refreshToken: r.refreshToken, user: r.user });
    } catch (err) {
      setError(errorText(err));
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login-card">
        <img src={emblem} alt="" className="login-logo" width={72} height={72} />
        <h1>Meat &amp; Marine</h1>
        <p className="muted">Shop admin · log in with the owner's mobile number</p>

        {step === 'phone' ? (
          <form onSubmit={sendCode} noValidate>
            <Field label="Mobile number">
              {(id) => (
                <div className="phone-input">
                  <span aria-hidden>+91</span>
                  <input
                    id={id}
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10 digit number"
                    value={phone}
                    disabled={busy}
                    onChange={(e) => { if (!requestInFlight.current) setPhone(cleanPhone(e.target.value)); }}
                    autoFocus
                  />
                </div>
              )}
            </Field>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button kind="primary" type="submit" busy={busy} className="btn-block">
              {waitingForCode ? 'Enter code' : 'Send code'}
            </Button>
          </form>
        ) : (
          <form onSubmit={logIn} noValidate>
            <p className="login-sent">
              Code sent for <strong>+91 {phone.slice(0, 5)} {phone.slice(5)}</strong>{' '}
              <button type="button" className="link" disabled={busy} onClick={() => { if (!requestInFlight.current) { setStep('phone'); setError(null); } }}>
                Change
              </button>
            </p>
            <p className="muted">Use the latest 6 digit code. It is valid for 5 minutes.</p>
            <Field label="Login code">
              {(id) => (
                <input
                  id={id}
                  className="code-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6 digit code"
                  value={code}
                  disabled={busy}
                  maxLength={6}
                  onChange={(e) => { if (!requestInFlight.current) setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); }}
                  autoFocus
                />
              )}
            </Field>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button kind="primary" type="submit" busy={busy} className="btn-block">
              Log in
            </Button>
            <p className="login-resend">
              {wait > 0 ? (
                <span className="muted">Send the code again in {wait}s</span>
              ) : (
                <button type="button" className="link" onClick={() => void sendCode()} disabled={busy}>
                  Send the code again
                </button>
              )}
            </p>
          </form>
        )}
      </div>
      <p className="login-foot muted">Only the shop's own team can log in here.</p>
    </main>
  );
}
