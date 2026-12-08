'use client';
import React from 'react';
import { api } from '../lib/api.js';
const enabled = process.env.NEXT_PUBLIC_IQRAVERSE_OTP_AUTH_ENABLED === '1';
const message = (e) =>
  e?.status === 429
    ? 'Too many requests. Please wait and try again.'
    : e?.status === 503
      ? 'Email service is temporarily unavailable. Try again later.'
      : e?.status === 404
        ? 'This authentication service is not available on the connected backend.'
        : e?.status === 400 || e?.status === 401
          ? 'Check the information entered. The code or token may be invalid or expired.'
          : 'Request failed. Please try again.';
function useRequest(busy) {
  const [pending, setPending] = React.useState(false),
    [notice, setNotice] = React.useState('');
  const lock = React.useRef(false);
  async function run(fn) {
    if (!enabled || busy || lock.current) return;
    lock.current = true;
    setPending(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(message(e));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return { run, notice, setNotice, locked: busy || pending || !enabled, pending };
}
const unavailable = (
  <p className="note" role="status">
    Email authentication is not enabled on this connection yet. No requests will be sent until the
    compatible backend is configured.
  </p>
);
const Back = ({ navigate, disabled }) => (
  <button
    className="accountTextButton"
    type="button"
    disabled={disabled}
    onClick={() => navigate('/login')}
  >
    Back to sign in
  </button>
);
export function OtpVerification({ busy, navigate }) {
  const [email, setEmail] = React.useState(''),
    [code, setCode] = React.useState(''),
    [verified, setVerified] = React.useState(false),
    [until, setUntil] = React.useState(0),
    [remaining, setRemaining] = React.useState(0);
  const { run, notice, setNotice, locked, pending } = useRequest(busy);
  React.useEffect(() => {
    if (!until) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [until]);
  const disabled = locked || verified;
  function verify(e) {
    e.preventDefault();
    run(async () => {
      await api.verifyEmailOtp(email.trim(), code);
      setCode('');
      setVerified(true);
      setNotice('Email verified successfully. You can now sign in.');
    });
  }
  function resend(e) {
    e.preventDefault();
    if (remaining > 0 || Date.now() < until) return;
    run(async () => {
      await api.resendVerification(email.trim());
      setCode('');
      setRemaining(60);
      setUntil(Date.now() + 60000);
      setNotice(
        'If the account is eligible, a new code will be sent. Check your inbox and spam folder.'
      );
    });
  }
  return (
    <div className="stack">
      <p>Enter your email and the six-digit verification code. Codes expire after 10 minutes.</p>
      {!enabled && unavailable}
      {notice && (
        <p className="note" role="status">
          {notice}
        </p>
      )}
      <form onSubmit={verify}>
        <label className="field">
          <span>Email address</span>
          <input
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            disabled={disabled}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Six-digit verification code</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            disabled={disabled}
            placeholder="000000"
          />
        </label>
        <button className="button full" type="submit" disabled={disabled || code.length !== 6}>
          {verified ? 'Email verified' : 'Verify email'}
        </button>
      </form>
      <form onSubmit={resend}>
        <button
          className="button secondary full"
          type="submit"
          disabled={disabled || remaining > 0 || !email.trim()}
        >
          {remaining > 0 ? `Resend code in ${remaining}s` : 'Resend verification code'}
        </button>
      </form>
      <Back navigate={navigate} disabled={busy || pending} />
    </div>
  );
}
export function PasswordRecovery({ busy, navigate }) {
  const [stage, setStage] = React.useState('request'),
    [done, setDone] = React.useState(false);
  const { run, notice, setNotice, locked, pending } = useRequest(busy);
  function send(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    run(async () => {
      if (stage === 'request') {
        await api.forgotPassword(String(data.get('email')).trim());
        setNotice(
          'If the account is eligible, password reset instructions will be sent. Check your inbox and spam folder.'
        );
      } else {
        const token = String(data.get('token')).trim(),
          password = String(data.get('password')),
          confirm = String(data.get('confirm'));
        if (password !== confirm) {
          setNotice('Passwords do not match.');
          return;
        }
        await api.resetPassword(token, password);
        form.reset();
        setDone(true);
        setNotice('Password reset successfully. Sign in with your new password.');
      }
    });
  }
  return (
    <div className="stack">
      {!enabled && unavailable}
      {notice && (
        <p className="note" role="status">
          {notice}
        </p>
      )}
      {!done && (
        <>
          <div className="actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy || pending}
              aria-pressed={stage === 'request'}
              onClick={() => {
                setStage('request');
                setNotice('');
              }}
            >
              Request reset
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={busy || pending}
              aria-pressed={stage === 'reset'}
              onClick={() => {
                setStage('reset');
                setNotice('');
              }}
            >
              I have a reset token
            </button>
          </div>
          <form key={stage} onSubmit={send}>
            {stage === 'request' ? (
              <>
                <p>Request password reset instructions for your account.</p>
                <label className="field">
                  <span>Email address</span>
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    disabled={locked}
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  Enter the reset token from your email and a new password. Resetting revokes
                  previous sessions.
                </p>
                <label className="field">
                  <span>Reset token</span>
                  <input
                    name="token"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    pattern="[a-fA-F0-9]{64}"
                    minLength={64}
                    maxLength={64}
                    required
                    disabled={locked}
                  />
                </label>
                <label className="field">
                  <span>New password (12 or more characters)</span>
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={1024}
                    required
                    disabled={locked}
                  />
                </label>
                <label className="field">
                  <span>Confirm new password</span>
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={1024}
                    required
                    disabled={locked}
                  />
                </label>
              </>
            )}
            <button className="button full" type="submit" disabled={locked}>
              {stage === 'request' ? 'Send reset instructions' : 'Reset password'}
            </button>
          </form>
        </>
      )}
      <Back navigate={navigate} disabled={busy || pending} />
    </div>
  );
}
