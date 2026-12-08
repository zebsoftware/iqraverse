// IqraVerse v3.3 â€” local same-origin web transport.
export const baseURL = '/api/v1';

// Shared same-origin API transport. Send authentication metadata and surface non-success responses.
export async function request(
  path,
  { token, method = 'GET', body, idempotencyKey, signal, webAuth = false } = {}
) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (webAuth || method !== 'GET') {
    headers['X-IqraVerse-Client'] = 'web';
    headers['X-IqraVerse-Csrf'] = '1';
  }
  const res = await fetch(`${baseURL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(payload?.message || `HTTP ${res.status}`);
    err.code = payload?.code;
    err.status = res.status;
    throw err;
  }
  return payload;
}

const authPost = (path, body, token) =>
  request(`/auth/${path}`, {
    method: 'POST',
    body,
    token,
    webAuth: true,
  });
// Single-flight within this JS runtime. No automatic retry of rotating credentials.
let pendingRefresh = null;
function refresh() {
  if (!pendingRefresh) {
    pendingRefresh = authPost('refresh', {}).finally(() => {
      pendingRefresh = null;
    });
  }
  return pendingRefresh;
}

const enc = encodeURIComponent;
const query = (obj) => {
  const p = new URLSearchParams(
    Object.entries(obj).filter(([, v]) => v !== undefined && v !== null)
  );
  return p.size ? `?${p}` : '';
};

export const api = {
  health: () => request('/health'),
  adminSources: (token) => request('/admin/nsct/sources', { token }),
  adminRecords: (token, params) => request(`/admin/nsct/records${query(params)}`, { token }),
  register: ({ displayName, email, password }) =>
    authPost('register', { displayName, email, password }),
  login: ({ email, password }) => authPost('login', { email, password }),
  googleLogin: (idToken) => authPost('google', { idToken }),
  verifyEmail: (token) => authPost('verify-email', { token }),
  verifyEmailOtp: (email, code) => authPost('verify-email', { email, code }),
  forgotPassword: (email) => authPost('forgot-password', { email }),
  resetPassword: (token, password) => authPost('reset-password', { token, password }),
  resendVerification: (email) => authPost('resend-verification', { email }),
  refresh,
  logout: (token) => authPost('logout', {}, token),
  me: (token) => request('/me', { token }),
  capabilities: (token) => request('/capabilities', { token, webAuth: true }),
  updateMe: (token, displayName) =>
    request('/me', { token, method: 'PATCH', body: { displayName }, webAuth: true }),
  variants: (token) => request('/exams/variants', { token }),
  subjects: (token, id, edition) =>
    request(`/exams/variants/${enc(id)}/subjects${query({ syllabusVersionId: edition })}`, {
      token,
    }),
  lessons: (token, topicId) => request(`/learning/topics/${enc(topicId)}/lessons`, { token }),
  lesson: (token, lessonId) => request(`/learning/lessons/${enc(lessonId)}`, { token }),
  blueprints: (token, id, edition) =>
    request(`/exams/variants/${enc(id)}/blueprints${query({ syllabusVersionId: edition })}`, {
      token,
    }),
  custom: (token, body, idempotencyKey) =>
    request('/attempts/custom', { token, method: 'POST', body, idempotencyKey }),
  mock: (token, blueprintId, idempotencyKey) =>
    request('/attempts/mock', { token, method: 'POST', body: { blueprintId }, idempotencyKey }),
  attempt: (token, id) => request(`/attempts/${enc(id)}`, { token }),
  discoverMockRecovery: (token) => request('/attempts/mock/recovery', { token, webAuth: true }),
  finalizeMockRecovery: (token, id, password) =>
    request(`/attempts/${enc(id)}/recover`, {
      token,
      method: 'POST',
      body: { action: 'finalize_saved_answers', password },
      webAuth: true,
    }),
  answer: (token, id, item, answer) =>
    request(`/attempts/${enc(id)}/answers/${enc(item)}`, {
      token,
      method: 'PUT',
      body: { answer },
    }),
  submit: (token, id) =>
    request(`/attempts/${enc(id)}/submit`, { token, method: 'POST', body: {} }),
  result: (token, id) => request(`/attempts/${enc(id)}/result`, { token }),
  integrity: (token, id, eventId) =>
    request(`/attempts/${enc(id)}/integrity-events`, {
      token,
      method: 'POST',
      body: { eventId, type: 'screen_away' },
    }),
  history: (token, params) => request(`/attempts${query(params)}`, { token }),
  progress: (token, id, params) => request(`/progress/${enc(id)}${query(params)}`, { token }),
};
