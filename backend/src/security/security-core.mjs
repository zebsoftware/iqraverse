// Pure security helpers: independent of NestJS and PostgreSQL for easy testing.
const errors = {
  400: ['VALIDATION_ERROR', 'Invalid request'],
  401: ['UNAUTHENTICATED', 'Authentication required or invalid'],
  403: ['FORBIDDEN', 'Access denied'],
  404: ['NOT_FOUND', 'Resource not found'],
  405: ['METHOD_NOT_ALLOWED', 'Method not allowed'],
  409: ['CONFLICT', 'Request conflicts with current state'],
  413: ['PAYLOAD_TOO_LARGE', 'Request body is too large'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type'],
  422: ['VALIDATION_ERROR', 'Invalid request'],
  429: ['RATE_LIMITED', 'Too many requests; try again later'],
  503: ['SERVICE_UNAVAILABLE','Service temporarily unavailable'],
};

// Only explicit application error codes from existing controllers are preserved.
const applicationCodes = new Set([
  'VALIDATION_ERROR', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND',
  'INVALID_BLUEPRINT', 'RETAKE_LIMIT', 'INSUFFICIENT_QUESTION_BANK',
  'IDEMPOTENCY_CONFLICT', 'ACTIVE_SECURE_MOCK', 'ATTEMPT_ACTIVE',
  'ATTEMPT_FINALIZED', 'CONFLICT', 'TRANSPORT_DENIED', 'EMAIL_ALREADY_EXISTS',
  'EMAIL_NOT_VERIFIED', 'INVALID_CREDENTIALS', 'ACCOUNT_DISABLED',
  'INVALID_TOKEN', 'INVALID_SESSION', 'ACCOUNT_CONFLICT',
]);

export function errorBody(status, response) {
  // Never send database errors, stack traces, or parser input to clients.
  if (status === 503) return {code:'SERVICE_UNAVAILABLE',message:'Service temporarily unavailable'};
  if (status >= 500) {
    return { code: 'INTERNAL_ERROR', message: 'Internal server error' };
  }
  const [code, message] = errors[status] ?? ['REQUEST_ERROR', 'Request failed'];
  // Retain stable domain codes, but use safe messages rather than raw exception text.
  if (response && applicationCodes.has(response.code)) {
    return { code: response.code, message };
  }
  return { code, message };
}

export function authRateKey(method, path) {
  if (method !== 'POST') return null;
  const normalized = path.toLowerCase().replace(/\/+$/, '');
  const match = /^\/api\/v1\/auth\/(login|register|refresh)$/.exec(normalized);
  return match?.[1] ?? null;
}

// One bounded, fixed-window counter per auth operation. All local clients share
// a budget intentionally; forwarded IP headers are never trusted.
export function createAuthLimiter({ now = Date.now, windowMs = 60_000,
  limits = { login: 20, register: 10, refresh: 60 } } = {}) {
  const windows = new Map();
  return (key) => {
    if (!Object.hasOwn(limits, key)) return { allowed: true };
    const time = now();
    let state = windows.get(key);
    if (!state || time >= state.expiresAt) {
      state = { count: 0, expiresAt: time + windowMs };
      windows.set(key, state);
    }
    if (state.count >= limits[key]) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((state.expiresAt - time) / 1000)) };
    }
    state.count += 1;
    return { allowed: true };
  };
}

export function isLoopback(address) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
}

export function localPort(env = process.env) {
  // This build still contains development-only authentication and admin routes.
  if (env.NODE_ENV === 'production') throw new Error('Local-only backend: production startup disabled');
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  return port;
}
