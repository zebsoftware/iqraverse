'use client';
import React from 'react';
import { api } from '../lib/api.js';
import { recoveryMetadata, recoveryResult, recoveryError } from '../lib/mock-recovery.js';

export const mockRecoveryEnabled = process.env.NEXT_PUBLIC_IQRAVERSE_MOCK_RECOVERY_ENABLED === '1';
// Previous-examination recovery UI; use the configured authenticated backend recovery contract.
export default function MockRecovery({ call, record, onDone, onCancel }) {
  const [candidate, setCandidate] = React.useState(null),
    [checked, setChecked] = React.useState(false),
    [pending, setPending] = React.useState(false),
    [notice, setNotice] = React.useState(''),
    [consent, setConsent] = React.useState(false);
  const inFlight = React.useRef(false);
  async function discover() {
    if (!mockRecoveryEnabled || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setNotice('');
    setCandidate(null);
    setChecked(false);
    setConsent(false);
    try {
      const a = recoveryMetadata(await call(api.discoverMockRecovery));
      if (a && record?.attemptId && a.attemptId !== record.attemptId)
        throw Error(
          'The saved attempt does not match the previous session. Contact your administrator.'
        );
      if (a && record && !record.attemptId && a.status !== 'active')
        throw Error(
          'An earlier finalized attempt cannot resolve an unknown creation request. Retry the original request first.'
        );
      setCandidate(a);
      setChecked(true);
    } catch (e) {
      setNotice(recoveryError(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  async function finalize(e) {
    e.preventDefault();
    if (!mockRecoveryEnabled || inFlight.current || !consent || !candidate) return;
    const form = e.currentTarget;
    const password = String(new FormData(form).get('password') || '');
    if (password.length < 8 || password.length > 1024) return;
    form.reset();
    setConsent(false);
    inFlight.current = true;
    setPending(true);
    setNotice('');
    try {
      const result = recoveryResult(
        await call(api.finalizeMockRecovery, candidate.attemptId, password),
        candidate.attemptId
      );
      onDone(result);
    } catch (e) {
      setNotice(recoveryError(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return (
    <section className="panel stack">
      <span className="tag">Previous exam session</span>
      <h2>Recover a previous examination</h2>
      <p>
        Use this only if the original login session is unavailable. Recovery does not resume an
        active examination. It finalizes saved answers and gives access to the graded result.
      </p>
      {notice && (
        <p className="mockWarning" role="alert">
          {notice}
        </p>
      )}
      {!candidate && (
        <button
          type="button"
          className="button secondary"
          disabled={pending || !mockRecoveryEnabled}
          onClick={discover}
        >
          {pending ? 'Checking…' : 'Check previous examination'}
        </button>
      )}
      {checked && !candidate && (
        <p className="note">
          No recoverable exam from a different session was returned. Retry the original session or
          contact support if an exam is still blocking you.
        </p>
      )}
      {candidate && (
        <>
          <div className="note">
            <strong>
              {candidate.status === 'active' ? 'Unfinished examination' : 'Finalized examination'}
            </strong>
            <p>Attempt reference: {candidate.attemptId.slice(-12).toUpperCase()}</p>
            <small>Deadline: {new Date(candidate.deadlineAt).toLocaleString()}</small>
          </div>
          <form className="stack" onSubmit={finalize}>
            <label className="field">
              <span>Confirm your account password</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                minLength={8}
                maxLength={1024}
                disabled={pending}
              />
            </label>
            <label className="mockConsent">
              <input
                type="checkbox"
                checked={consent}
                disabled={pending}
                onChange={(e) => setConsent(e.target.checked)}
              />{' '}
              I understand that any active examination will end permanently. Only answers and
              integrity reports already saved by the server are guaranteed to be retained.
            </label>
            <button type="submit" className="button" disabled={pending || !consent}>
              {pending
                ? 'Contacting server…'
                : candidate.status === 'active'
                  ? 'Finalize saved answers'
                  : 'Recover finalized result'}
            </button>
          </form>
        </>
      )}
      <button type="button" className="button secondary" disabled={pending} onClick={onCancel}>
        Back to mock exams
      </button>
    </section>
  );
}
