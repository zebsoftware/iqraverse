import test from 'node:test';
import assert from 'node:assert/strict';
import { studentProxy } from '../lib/student-proxy.mjs';
const origin = 'https://web.example.com',
  railway = 'https://iqraverse-production-c4667bc0.up.railway.app',
  secret = 'a'.repeat(64),
  token = 'b'.repeat(64);
const env = {
  IQRAVERSE_API_ORIGIN: railway,
  IQRAVERSE_WEB_PROXY_ENABLED: '1',
  AUTH_WEB_ORIGIN: origin,
  AUTH_WEB_PROXY_SECRET: secret,
};
const req = (path, method = 'GET', extra = {}, body) =>
  new Request(origin + '/api/v1' + path, {
    method,
    headers: extra,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const post = {
  origin,
  'x-iqraverse-client': 'web',
  'x-iqraverse-csrf': '1',
  'content-type': 'application/json',
};
const never = () => {
  throw Error('must not forward');
};
test('production proxy disabled without exact configuration; admin and cross-origin denied', async () => {
  assert.equal((await studentProxy(req('/health'), {}, never)).status, 503);
  assert.equal((await studentProxy(req('/admin/nsct/sources'), env, never)).status, 404);
  assert.equal(
    (
      await studentProxy(
        req('/auth/login', 'POST', { ...post, origin: 'https://evil.example.com' }, {}),
        env,
        never
      )
    ).status,
    403
  );
  assert.equal(
    (
      await studentProxy(
        req('/auth/login', 'POST', { 'content-type': 'application/json' }, {}),
        env,
        never
      )
    ).status,
    403
  );
});
test('proxy replaces spoofed proof and drops cookies and untrusted forwarding headers on student data', async () => {
  const result = await studentProxy(
    req('/me', 'GET', {
      authorization: 'Bearer access',
      cookie: 'iqraverse_refresh=' + token,
      'x-forwarded-for': '1.2.3.4',
      'x-iqraverse-web-proxy': 'evil',
    }),
    env,
    async (url, init) => {
      assert.equal(url, railway + '/api/v1/me');
      assert.equal(init.headers.get('authorization'), 'Bearer access');
      assert.equal(init.headers.get('x-iqraverse-web-proxy'), secret);
      assert.equal(init.headers.has('cookie'), false);
      assert.equal(init.headers.has('x-forwarded-for'), false);
      assert.equal(init.redirect, 'manual');
      return Response.json({ id: 'student' });
    }
  );
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal((await result.json()).id, 'student');
});
test('refresh forwards only named cookie and preserves strict host-only cookie', async () => {
  const cookie =
    'iqraverse_refresh=' + token + '; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict';
  const result = await studentProxy(
    req(
      '/auth/refresh',
      'POST',
      { ...post, cookie: 'other=private; iqraverse_refresh=' + token },
      {}
    ),
    env,
    async (url, init) => {
      assert.equal(init.headers.get('cookie'), 'iqraverse_refresh=' + token);
      assert.equal(init.headers.get('origin'), origin);
      assert.equal(init.headers.get('x-iqraverse-csrf'), '1');
      assert.deepEqual(JSON.parse(init.body.toString()), {});
      return Response.json(
        { accessToken: 'access', expiresIn: 900, user: {} },
        { headers: { 'Set-Cookie': cookie } }
      );
    }
  );
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('set-cookie'), cookie);
});
test('proxy refuses redirects, leaked native credentials and insecure cookies', async () => {
  const login = req('/auth/login', 'POST', post, {});
  assert.equal(
    (await studentProxy(login, env, async () => Response.json({ refreshToken: token }))).status,
    503
  );
  assert.equal(
    (
      await studentProxy(req('/auth/login', 'POST', post, {}), env, async () =>
        Response.json(
          { accessToken: 'x' },
          { headers: { 'Set-Cookie': 'iqraverse_refresh=' + token + '; Path=/' } }
        )
      )
    ).status,
    503
  );
  assert.equal(
    (
      await studentProxy(
        req('/me'),
        env,
        async () =>
          new Response(null, { status: 302, headers: { location: 'https://evil.example.com' } })
      )
    ).status,
    503
  );
});
