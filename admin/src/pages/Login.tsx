import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, errorText } from '../api';
import { ArrowRight, BellRing, Boxes, ImagePlus, ShieldCheck } from 'lucide-react';
import { Affix, Button, Field } from '../components/ui';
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
      <section className="login-brand" aria-hidden>
        <div className="login-brand-top">
          <img src={emblem} alt="" width={44} height={44} />
          <span>
            <strong>Meat &amp; Marine</strong>
            <small>Shop admin</small>
          </span>
        </div>
        <div className="login-brand-copy">
          <h2>Run the whole shop from one screen.</h2>
          <ul>
            <li>
              <BellRing size={18} strokeWidth={2} /> New orders ring here the moment they come in
            </li>
            <li>
              <Boxes size={18} strokeWidth={2} /> Stock, prices and sizes in one place
            </li>
            <li>
              <ImagePlus size={18} strokeWidth={2} /> Your own photos, cropped to fit the app
            </li>
          </ul>
        </div>
        <p className="login-brand-foot">Fresh fish &amp; meat, cleaned and delivered</p>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <img src={emblem} alt="" className="login-logo" width={56} height={56} />
          <h1>{step === 'phone' ? 'Log in' : 'Enter the code'}</h1>
          <p className="muted">{step === 'phone' ? 'Use the mobile number of the shop’s owner or team.' : 'We sent a 6 digit code by SMS. It is valid for 5 minutes.'}</p>

          {step === 'phone' ? (
            <form onSubmit={sendCode} noValidate className="login-form">
              <Field label="Mobile number">
                {(id) => (
                  <Affix prefix="+91">
                    <input
                      id={id}
                      className="input input-lg"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder="10 digit number"
                      value={phone}
                      disabled={busy}
                      onChange={(e) => {
                        if (!requestInFlight.current) setPhone(cleanPhone(e.target.value));
                      }}
                      autoFocus
                    />
                  </Affix>
                )}
              </Field>
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button kind="primary" size="lg" type="submit" busy={busy} block iconRight={ArrowRight}>
                {waitingForCode ? 'Enter code' : 'Send code'}
              </Button>
            </form>
          ) : (
            <form onSubmit={logIn} noValidate className="login-form">
              <p className="login-sent">
                <span>
                  Sent to <strong>+91 {phone.slice(0, 5)} {phone.slice(5)}</strong>
                </span>
                <button
                  type="button"
                  className="text-btn"
                  disabled={busy}
                  onClick={() => {
                    if (!requestInFlight.current) {
                      setStep('phone');
                      setError(null);
                    }
                  }}
                >
                  Change number
                </button>
              </p>
              <Field label="Login code">
                {(id) => (
                  <input
                    id={id}
                    className="input code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="••••••"
                    value={code}
                    disabled={busy}
                    maxLength={6}
                    onChange={(e) => {
                      if (!requestInFlight.current) setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    }}
                    autoFocus
                  />
                )}
              </Field>
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button kind="primary" size="lg" type="submit" busy={busy} block>
                Log in
              </Button>
              <p className="login-resend">
                {wait > 0 ? (
                  <span className="muted">Send the code again in {wait}s</span>
                ) : (
                  <button type="button" className="text-btn" onClick={() => void sendCode()} disabled={busy}>
                    Send the code again
                  </button>
                )}
              </p>
            </form>
          )}
        </div>
        <p className="login-foot muted">
          <ShieldCheck size={14} strokeWidth={2} aria-hidden /> Only the shop’s own team can log in here.
        </p>
      </section>
    </main>
  );
}
