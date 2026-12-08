'use client';
import React from 'react';
import { api } from '../lib/api.js';
import { verificationToken, verificationMessage } from '../lib/verification.js';
const enabled = process.env.NEXT_PUBLIC_IQRAVERSE_WEB_VERIFICATION_ENABLED === '1';
export default function EmailVerification({ busy, navigate }) {
  const [pending, setPending] = React.useState(false),
    [notice, setNotice] = React.useState(''),
    [verified, setVerified] = React.useState(false);
  const inFlight = React.useRef(false);
  async function send(e, kind) {
    e.preventDefault();
    if (!enabled || busy || inFlight.current) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    inFlight.current = true;
    setPending(true);
    setNotice('');
    try {
      if (kind === 'verify') {
        const token = verificationToken(data.get('token'));
        await api.verifyEmail(token);
        form.reset();
        setVerified(true);
        setNotice('Email verified. You can now sign in.');
      } else {
        await api.resendVerification(String(data.get('email') ?? '').trim());
        setNotice(
          'If the account is eligible, a verification email will be sent. Check your inbox and spam folder.'
        );
      }
    } catch (error) {
      setNotice(verificationMessage(error));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  const locked = busy || pending || !enabled || verified;
  return (
    <div className="stack">
      <p>Use the verification token from your email or request a new verification message.</p>
      {!enabled && (
        <p className="note" role="status">
          Browser email verification is awaiting backend release. No verification requests are sent
          in this configuration.
        </p>
      )}
      {notice && (
        <p className="accountNotice note" role="status">
          {notice}
        </p>
      )}
      <form onSubmit={(e) => send(e, 'verify')}>
        <label className="field">
          <span>Verification token</span>
          <input
            name="token"
            type="password"
            required
            minLength={64}
            maxLength={64}
            pattern="[a-fA-F0-9]{64}"
            autoComplete="off"
            spellCheck={false}
            disabled={locked}
          />
        </label>
        <button className="button full" type="submit" disabled={locked}>
          Verify email
        </button>
      </form>
      <form onSubmit={(e) => send(e, 'resend')}>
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
        <button className="button secondary full" type="submit" disabled={locked}>
          Resend verification email
        </button>
      </form>
      <button
        className="accountTextButton"
        type="button"
        disabled={busy || pending}
        onClick={() => navigate('/login')}
      >
        Back to sign in
      </button>
    </div>
  );
}
