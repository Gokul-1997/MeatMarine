import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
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

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter a 10 digit mobile number.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ resendAfterSeconds: number }>('/auth/otp/send', { body: { phone }, auth: false });
      setStep('code');
      setCode('');
      setWait(r.resendAfterSeconds ?? 30);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function logIn(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(code)) {
      setError('Enter the code.');
      return;
    }
    unlockSound();
    setBusy(true);
    setError(null);
    try {
      const r = await api<Session>('/auth/otp/verify', { body: { phone, code, staffOnly: true }, auth: false });
      setSession({ accessToken: r.accessToken, refreshToken: r.refreshToken, user: r.user });
    } catch (err) {
      setError(errorText(err));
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
                    onChange={(e) => setPhone(cleanPhone(e.target.value))}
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
              Send code
            </Button>
          </form>
        ) : (
          <form onSubmit={logIn} noValidate>
            <p className="login-sent">
              Code sent for <strong>+91 {phone.slice(0, 5)} {phone.slice(5)}</strong>{' '}
              <button type="button" className="link" onClick={() => (setStep('phone'), setError(null))}>
                Change
              </button>
            </p>
            <Field label="Login code">
              {(id) => (
                <input
                  id={id}
                  className="code-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6 digit code"
                  value={code}
                  maxLength={6}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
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
