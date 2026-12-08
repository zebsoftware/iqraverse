import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../lib/api.js';
test('OTP and password recovery use same-origin web POST contract', async () => {
  const old = globalThis.fetch,
    calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response(JSON.stringify({ message: 'ok' }), { status: 200 });
  };
  try {
    await api.verifyEmailOtp('student@example.invalid', '012345');
    await api.resendVerification('student@example.invalid');
    await api.forgotPassword('student@example.invalid');
    await api.resetPassword('a'.repeat(64), 'example-password');
    assert.deepEqual(
      calls.map((x) => [x.url, JSON.parse(x.opts.body)]),
      [
        ['/api/v1/auth/verify-email', { email: 'student@example.invalid', code: '012345' }],
        ['/api/v1/auth/resend-verification', { email: 'student@example.invalid' }],
        ['/api/v1/auth/forgot-password', { email: 'student@example.invalid' }],
        ['/api/v1/auth/reset-password', { token: 'a'.repeat(64), password: 'example-password' }],
      ]
    );
    for (const { opts } of calls) {
      assert.equal(opts.method, 'POST');
      assert.equal(opts.headers['X-IqraVerse-Client'], 'web');
      assert.equal(opts.headers['X-IqraVerse-Csrf'], '1');
      assert.equal(opts.cache, 'no-store');
      assert.equal(opts.credentials, 'same-origin');
    }
  } finally {
    globalThis.fetch = old;
  }
});
