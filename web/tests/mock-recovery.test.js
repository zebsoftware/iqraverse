import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryMetadata, recoveryResult, recoveryError } from '../lib/mock-recovery.js';
import { api } from '../lib/api.js';
const id = '01234567-89ab-4def-8123-456789abcdef',
  time = '2026-12-01T12:00:00Z';
const a = {
  attemptId: id,
  status: 'active',
  action: 'finalize_saved_answers',
  deadlineAt: time,
  serverTime: time,
};
test('lost-session metadata and finalized result require matching identities', () => {
  assert.equal(recoveryMetadata({ attempt: null }), null);
  assert.deepEqual(recoveryMetadata({ attempt: a }), a);
  assert.throws(() => recoveryMetadata({ attempt: { ...a, action: 'resume' } }));
  assert.throws(() => recoveryMetadata({ attempt: { ...a, attemptId: 'wrong' } }));
  const r = {
    attemptId: id,
    mode: 'mock',
    variantId: id,
    syllabusVersionId: id,
    blueprintId: id,
    submittedAt: time,
    review: [],
    earnedMarks: 2,
    availableMarks: 100,
  };
  assert.equal(recoveryResult({ recovery: 'finalized', result: r }, id), r);
  assert.throws(() => recoveryResult({ recovery: 'finalized', result: r }, 'wrong'));
  assert.throws(() => recoveryResult({ recovery: 'resumed', result: r }, id));
  assert.throws(() =>
    recoveryResult({ recovery: 'finalized', result: { ...r, earnedMarks: 101 } }, id)
  );
  assert.doesNotMatch(recoveryError({ status: 401, message: 'private data' }), /private data/);
});
test('lost-session recovery uses exact same-origin authenticated contract', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({}) };
  };
  try {
    await api.discoverMockRecovery('access');
    await api.finalizeMockRecovery('access', id, 'example-test-password');
    assert.equal(calls[0].url, '/api/v1/attempts/mock/recovery');
    assert.equal(calls[0].opts.method, 'GET');
    assert.equal(calls[1].url, `/api/v1/attempts/${id}/recover`);
    assert.equal(calls[1].opts.method, 'POST');
    assert.equal(calls[1].opts.headers.Authorization, 'Bearer access');
    assert.equal(calls[1].opts.headers['X-IqraVerse-Csrf'], '1');
    assert.deepEqual(JSON.parse(calls[1].opts.body), {
      action: 'finalize_saved_answers',
      password: 'example-test-password',
    });
    assert.equal(calls[1].opts.cache, 'no-store');
  } finally {
    globalThis.fetch = original;
  }
});
