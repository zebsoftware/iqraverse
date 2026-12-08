import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, baseURL } from '../lib/api.js';
import { accountRole, buildQuiz, answersOf, optionLabel, historyParams } from '../lib/live.js';
const variant = { id: 'v', examCode: 'NSCT', activeSyllabusId: 's' };
const subjects = [
  { id: 'a', topics: [{ id: 't1' }, { id: 't2' }] },
  { id: 'b', topics: [{ id: 't3' }] },
];
test('server roles only', () => {
  assert.equal(accountRole({ roles: ['student'] }), 'student');
  assert.equal(accountRole({ roles: ['student', 'admin'] }), 'admin');
  assert.equal(accountRole({ role: 'admin' }), undefined);
});
test('quiz scope and contract', () => {
  assert.deepEqual(buildQuiz(variant, subjects, 'a', 'all', 'mixed', 3), {
    variantId: 'v',
    topicIds: ['t1', 't2'],
    difficulty: 'mixed',
    count: 3,
    formats: ['single_select'],
  });
  assert.throws(() => buildQuiz(variant, subjects, 'a', 't3', 'mixed', 3));
  assert.throws(() =>
    buildQuiz({ ...variant, examCode: 'NAT' }, subjects, 'all', 'all', 'mixed', 3)
  );
  assert.throws(() => buildQuiz(variant, subjects, 'all', 'all', 'mixed', 101));
});
test('server answers and result option labels', () => {
  assert.deepEqual(answersOf({ savedAnswers: [{ itemId: 'i', answer: 'A' }] }), { i: 'A' });
  assert.equal(optionLabel({ options: [{ id: 'A', label: 'Alpha' }] }, 'A'), 'Alpha');
  assert.equal(optionLabel({}, null), 'Unanswered');
});
test('history parameters scoped by variant and edition', () => {
  assert.deepEqual(historyParams(variant, 'c'), {
    variantId: 'v',
    syllabusVersionId: 's',
    mode: 'practice',
    limit: 20,
    cursor: 'c',
  });
});
test('web auth transport and no refresh credential in body', async () => {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response(
      JSON.stringify({ accessToken: 'mock', expiresIn: 900, user: { roles: ['student'] } }),
      { status: 200 }
    );
  };
  assert.equal(baseURL, '/api/v1');
  await api.register({
    displayName: 'Local',
    email: 'test@example.com',
    password: 'fictional-password',
  });
  await api.login({ email: 'test@example.com', password: 'fictional-password' });
  await Promise.all([api.refresh(), api.refresh()]);
  await api.logout('mock');
  assert.equal(calls.length, 4);
  assert.deepEqual(JSON.parse(calls[0].opts.body), {
    displayName: 'Local',
    email: 'test@example.com',
    password: 'fictional-password',
  });
  assert.deepEqual(JSON.parse(calls[1].opts.body), {
    email: 'test@example.com',
    password: 'fictional-password',
  });
  for (const { opts } of calls) {
    assert.equal(opts.headers['X-IqraVerse-Client'], 'web');
    assert.equal(opts.headers['X-IqraVerse-Csrf'], '1');
    assert.equal(opts.credentials, 'same-origin');
  }
  assert.equal(calls[2].opts.body, '{}');
  assert.equal(calls[3].opts.body, '{}');
  assert.equal(calls[3].opts.headers.Authorization, 'Bearer mock');
});
test('practice and analytics request paths', async () => {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response('{}');
  };
  await api.custom('mock', { variantId: 'v' }, 'key');
  await api.answer('mock', 'a', 'i', 'A');
  await api.submit('mock', 'a');
  await api.history('mock', historyParams(variant));
  await api.progress('mock', 'v', { mode: 'practice' });
  await api.adminRecords('mock', { batchId: 'b' });
  assert.equal(calls[0].opts.headers['Idempotency-Key'], 'key');
  assert.equal(calls[1].url, '/api/v1/attempts/a/answers/i');
  assert.equal(calls[1].opts.method, 'PUT');
  assert.equal(calls[1].opts.body, '{"answer":"A"}');
  assert.equal(calls[2].url, '/api/v1/attempts/a/submit');
  assert.ok(calls[3].url.includes('syllabusVersionId=s'));
  assert.equal(calls[4].url, '/api/v1/progress/v?mode=practice');
  assert.equal(calls[5].url, '/api/v1/admin/nsct/records?batchId=b');
});
test('backend errors surfaced without local fallback', async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        code: 'INSUFFICIENT_QUESTION_BANK',
        message: 'Not enough eligible questions',
      }),
      { status: 409 }
    );
  await assert.rejects(
    api.custom('mock', {}, 'key'),
    (e) => e.status === 409 && e.code === 'INSUFFICIENT_QUESTION_BANK'
  );
});
