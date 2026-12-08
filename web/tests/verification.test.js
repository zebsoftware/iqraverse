import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../lib/api.js';
import { verificationToken, verificationMessage } from '../lib/verification.js';
test('verification token validation', () => {
  assert.equal(verificationToken('a'.repeat(64)), 'a'.repeat(64));
  for (const value of ['', 'not-a-token', 'z'.repeat(64)])
    assert.throws(() => verificationToken(value));
});
test('verification and resend use web POST transport and no-store', async () => {
  const calls = [];
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      calls.push([url, opts]);
      return new Response(JSON.stringify({ message: 'OK' }));
    };
    await api.verifyEmail('a'.repeat(64));
    await api.resendVerification('student@example.invalid');
    assert.deepEqual(
      calls.map(([url, opts]) => [url, JSON.parse(opts.body)]),
      [
        ['/api/v1/auth/verify-email', { token: 'a'.repeat(64) }],
        ['/api/v1/auth/resend-verification', { email: 'student@example.invalid' }],
      ]
    );
    for (const [, opts] of calls) {
      assert.equal(opts.method, 'POST');
      assert.equal(opts.headers['X-IqraVerse-Client'], 'web');
      assert.equal(opts.headers['X-IqraVerse-Csrf'], '1');
      assert.equal(opts.cache, 'no-store');
      assert.equal(opts.credentials, 'same-origin');
    }
  } finally {
    globalThis.fetch = previous;
  }
});
test('verification errors do not display arbitrary backend payloads', () => {
  assert.match(verificationMessage({ status: 429, message: 'secret' }), /Too many/);
  assert.doesNotMatch(verificationMessage({ status: 503, message: 'secret' }), /secret/);
});
