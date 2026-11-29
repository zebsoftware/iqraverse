import test from 'node:test';
import assert from 'node:assert/strict';
import { errorBody, authRateKey, createAuthLimiter, isLoopback, localPort } from './security-core.mjs';

test('internal exceptions never expose sensitive text', () => {
  assert.deepEqual(errorBody(500, { code: 'VALIDATION_ERROR', message: 'SECRET' }),
    { code: 'INTERNAL_ERROR', message: 'Internal server error' });
});
test('existing domain codes survive with sanitized messages', () => {
  assert.deepEqual(errorBody(409, { code: 'INSUFFICIENT_QUESTION_BANK', message: 'raw' }),
    { code: 'INSUFFICIENT_QUESTION_BANK', message: 'Request conflicts with current state' });
});
test('framework and parser errors use predictable safe bodies', () => {
  assert.equal(errorBody(400, { message: ['raw password'] }).code, 'VALIDATION_ERROR');
  assert.equal(errorBody(413).code, 'PAYLOAD_TOO_LARGE');
  assert.equal(errorBody(404).code, 'NOT_FOUND');
});
test('only selected authentication routes are throttled', () => {
  assert.equal(authRateKey('POST', '/API/v1/Auth/Login/'), 'login');
  assert.equal(authRateKey('POST', '/api/v1/auth/logout'), null);
  assert.equal(authRateKey('PUT', '/api/v1/attempts/a/answers/b'), null);
  assert.equal(authRateKey('GET', '/api/v1/auth/login'), null);
});
test('rate limit blocks excess, separates operations and resets', () => {
  let time = 0;
  const allow = createAuthLimiter({ now: () => time, limits: { login: 2, refresh: 1 } });
  assert.equal(allow('login').allowed, true);
  assert.equal(allow('login').allowed, true);
  assert.deepEqual(allow('login'), { allowed: false, retryAfter: 60 });
  assert.equal(allow('refresh').allowed, true);
  assert.equal(allow(null).allowed, true);
  time = 60_000;
  assert.equal(allow('login').allowed, true);
});
test('loopback only and production disabled', () => {
  assert.equal(isLoopback('127.0.0.1'), true);
  assert.equal(isLoopback('::ffff:127.0.0.1'), true);
  assert.equal(isLoopback('192.168.1.1'), false);
  assert.equal(localPort({}), 3001);
  assert.throws(() => localPort({ PORT: 'abc' }));
  assert.throws(() => localPort({ NODE_ENV: 'production' }));
});
