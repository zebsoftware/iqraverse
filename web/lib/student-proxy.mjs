// Server-only production student proxy. Never import this in a client component.
const railway = 'https://iqraverse-production-c4667bc0.up.railway.app';
const hex = /^[a-f0-9]{64}$/;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const routes = [
  ['GET', /^\/api\/v1\/(health|me|capabilities|attempts|attempts\/mock\/recovery)$/],
  ['PATCH', /^\/api\/v1\/me$/],
  [
    'POST',
    /^\/api\/v1\/auth\/(register|login|google|refresh|logout|verify-email|resend-verification|forgot-password|reset-password)$/,
  ],
  ['GET', new RegExp('^/api/v1/exams/variants(?:/' + uuid + '/(?:subjects|blueprints))?$', 'i')],
  [
    'GET',
    new RegExp('^/api/v1/learning/(?:topics/' + uuid + '/lessons|lessons/' + uuid + ')$', 'i'),
  ],
  ['POST', /^\/api\/v1\/attempts\/(custom|mock)$/],
  ['GET', new RegExp('^/api/v1/attempts/' + uuid + '(?:/result)?$', 'i')],
  ['PUT', new RegExp('^/api/v1/attempts/' + uuid + '/answers/' + uuid + '$', 'i')],
  ['POST', new RegExp('^/api/v1/attempts/' + uuid + '/(submit|integrity-events|recover)$', 'i')],
  ['GET', new RegExp('^/api/v1/progress/' + uuid + '$', 'i')],
];
const failure = (status, code, message) =>
  Response.json({ code, message }, { status, headers: { 'Cache-Control': 'no-store' } });
const unavailable = () =>
  failure(503, 'SERVICE_UNAVAILABLE', 'Student API temporarily unavailable');
const forbidden = () => failure(403, 'TRANSPORT_DENIED', 'Request not permitted');
const maxBody = 65536;
async function boundedBody(request) {
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        await reader.cancel();
        throw Error('large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}
// Production server-side boundary for allowed student API requests and trusted upstream forwarding.
export async function studentProxy(request, env = process.env, send = fetch) {
  const origin = env.AUTH_WEB_ORIGIN,
    secret = env.AUTH_WEB_PROXY_SECRET;
  if (
    env.IQRAVERSE_API_ORIGIN !== railway ||
    env.IQRAVERSE_WEB_PROXY_ENABLED !== '1' ||
    !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
      origin || ''
    ) ||
    origin === railway ||
    !hex.test(secret || '')
  )
    return unavailable();
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method,
    h = request.headers;
  if (!routes.some(([m, r]) => m === method && r.test(path)))
    return failure(404, 'NOT_FOUND', 'Resource not found');
  if (url.search.length > 4096) return failure(400, 'VALIDATION_ERROR', 'Invalid query');
  if (h.has('origin') && h.get('origin') !== origin) return forbidden();
  if (h.has('sec-fetch-site') && !['same-origin', 'none'].includes(h.get('sec-fetch-site')))
    return forbidden();
  if (
    method !== 'GET' &&
    (h.get('origin') !== origin ||
      h.get('x-iqraverse-csrf') !== '1' ||
      h.get('x-iqraverse-client') !== 'web')
  )
    return forbidden();
  const headers = new Headers({
    Accept: 'application/json',
    'X-IqraVerse-Client': 'web',
    'X-IqraVerse-Web-Proxy': secret,
  });
  if (h.has('origin')) headers.set('Origin', origin);
  if (method !== 'GET') headers.set('X-IqraVerse-CSRF', '1');
  if (h.has('sec-fetch-site')) headers.set('Sec-Fetch-Site', h.get('sec-fetch-site'));
  const bearer = h.get('authorization');
  if (bearer) {
    if (!/^Bearer [^\s,]{1,8192}$/.test(bearer)) return forbidden();
    headers.set('Authorization', bearer);
  }
  const idem = h.get('idempotency-key');
  if (idem) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(idem))
      return failure(400, 'VALIDATION_ERROR', 'Invalid idempotency key');
    headers.set('Idempotency-Key', idem);
  }
  if (['/api/v1/auth/refresh', '/api/v1/auth/logout'].includes(path)) {
    const cookies = (h.get('cookie') || '')
      .split(';')
      .map((x) => x.trim())
      .filter((x) => x.startsWith('iqraverse_refresh='));
    if (cookies.length !== 1 || !hex.test(cookies[0].slice('iqraverse_refresh='.length)))
      return failure(401, 'UNAUTHENTICATED', 'Authentication required or invalid');
    headers.set('Cookie', cookies[0]);
  }
  let body;
  if (method !== 'GET') {
    const ct = h.get('content-type');
    if (
      (request.body || path.startsWith('/api/v1/auth/')) &&
      !/^application\/json(?:\s*;|$)/i.test(ct || '')
    )
      return failure(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type');
    if (ct) headers.set('Content-Type', ct);
    try {
      body = await boundedBody(request);
    } catch {
      return failure(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    }
  }
  try {
    const response = await send(railway + path + url.search, {
      method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    if (response.status >= 300 && response.status < 400) return unavailable();
    const payload = await response.json();
    if (!payload || typeof payload !== 'object' || Object.hasOwn(payload, 'refreshToken'))
      return unavailable();
    const out = Response.json(payload, {
      status: response.status,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
    const retry = response.headers.get('retry-after');
    if (retry && /^\d{1,8}$/.test(retry)) out.headers.set('Retry-After', retry);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) {
      if (
        ![
          '/api/v1/auth/login',
          '/api/v1/auth/google',
          '/api/v1/auth/refresh',
          '/api/v1/auth/logout',
        ].includes(path) ||
        cookies.length !== 1
      )
        return unavailable();
      const c = cookies[0],
        parts = c.split(';').map((x) => x.trim().toLowerCase());
      if (
        !/^iqraverse_refresh=(?:[a-f0-9]{64})?$/.test(c.split(';')[0]) ||
        !parts.includes('httponly') ||
        !parts.includes('secure') ||
        !parts.includes('samesite=strict') ||
        !parts.includes('path=/api/v1/auth') ||
        parts.some((x) => x.startsWith('domain='))
      )
        return unavailable();
      out.headers.append('Set-Cookie', c);
    }
    return out;
  } catch {
    return unavailable();
  }
}
