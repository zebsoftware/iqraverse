import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { readFileSync } from 'node:fs';

// This script is intentionally limited to the dedicated local test student.
const email = process.argv[2];
const password = process.env.IQRAVERSE_DEMO_PASSWORD;
const port = Number(process.env.PORT || 3001);
const database = new URL(process.env.DATABASE_URL || 'http://invalid');
assert.ok(process.env.NODE_ENV !== 'production' &&
  process.env.AUTH_LOCAL_HTTP === '1' && process.env.AUTH_LOCAL_NATIVE === '1',
  'Enable local authentication flags first.');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) &&
  database.pathname === '/iqraverse_demo' && process.env.IQRAVERSE_DEMO === '1', 'Local development database required.');
assert.ok(email === 'student@example.invalid' && password && process.argv[3] === '--confirm-local',
  'Usage: node prisma/test-nsct-mock-http.mjs student@example.invalid --confirm-local (password in environment)');
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid port');
const base = `http://127.0.0.1:${port}/api/v1`;
const nativeHeaders = { 'X-IqraVerse-Client': 'native' };

// Use node:http because fetch adds a browser-style header rejected by native auth.
async function request(path, expectedStatus, { method, body, headers = {}, access } = {}) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const requestHeaders = { ...headers };
  if (payload !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
    requestHeaders['Content-Length'] = Buffer.byteLength(payload);
  }
  if (access) requestHeaders.Authorization = `Bearer ${access}`;
  const response = await new Promise((resolve, reject) => {
    const req = http.request(base + path, {
      method: method ?? (payload === undefined ? 'GET' : 'POST'), headers: requestHeaders,
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        raw += chunk;
        if (raw.length > 2 * 1024 * 1024) res.destroy(Error('Response too large'));
      });
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, raw }));
    });
    req.on('error', reject);
    req.setTimeout(90000, () => req.destroy(Error('HTTP request timed out')));
    req.end(payload);
  });
  let data;
  try { data = JSON.parse(response.raw); }
  catch { throw Error(`${path}: non-JSON HTTP ${response.status}`); }
  // Never log the response body: login responses contain private tokens.
  const code = typeof data?.code === 'string' && /^[A-Z_0-9]{1,80}$/.test(data.code)
    ? ` (${data.code})` : '';
  assert.equal(response.status, expectedStatus,
    `${path}: HTTP ${response.status}${code}, expected ${expectedStatus}`);
  return data;
}

// Original fixtures are the test oracle, not a live answer-key endpoint.
const fixtures = [1, 2].flatMap(version => JSON.parse(readFileSync(
  new URL(`./fixtures/nsct-original-v${version}.json`, import.meta.url), 'utf8')));
const byPrompt = new Map(fixtures.map(row => [row.prompt, row]));
assert.equal(fixtures.length, 100);
assert.equal(byPrompt.size, 100);
const quotas = [5, 5, 10, 10, 10, 10, 10, 10, 10, 20];
const publicItemKeys = ['id', 'topicId', 'format', 'prompt', 'options', 'marks'].sort();

function checkMock(attempt, blueprint, subjects) {
  assert.equal(attempt.mode, 'mock');
  assert.equal(attempt.status, 'active');
  assert.equal(attempt.blueprintId, blueprint.id);
  assert.equal(attempt.items.length, 100);
  assert.equal(new Set(attempt.items.map(item => item.id)).size, 100);
  assert.equal(new Set(attempt.items.map(item => item.prompt)).size, 100);
  assert.equal(Date.parse(attempt.deadlineAt) - Date.parse(attempt.startedAt), 7200000);
  assert.ok(Date.parse(attempt.serverTime) < Date.parse(attempt.deadlineAt));
  assert.equal(attempt.integrity.policy.violationLimit, 3);
  assert.equal(attempt.integrity.policy.graceSeconds, 3);
  assert.equal(attempt.integrity.countedViolations, 0);
  assert.equal(attempt.integrity.flagged, false);
  assert.ok(!Object.hasOwn(attempt, 'resultSnapshot'));
  const topicSubjects = new Map(subjects.flatMap(subject =>
    subject.topics.map(topic => [topic.id, subject.id])));
  const counts = new Map();
  for (const item of attempt.items) {
    // Exact public shape catches accidental answer/explanation fields before submission.
    assert.deepEqual(Object.keys(item).sort(), publicItemKeys);
    assert.equal(item.format, 'single_select');
    assert.equal(item.marks, 1);
    assert.equal(item.options.length, 4);
    assert.equal(new Set(item.options.map(option => option.id)).size, 4);
    for (const option of item.options) assert.deepEqual(Object.keys(option).sort(), ['id', 'label']);
    const fixture = byPrompt.get(item.prompt);
    assert.ok(fixture, 'Unexpected question outside the original development bank');
    assert.deepEqual(item.options.map(option => option.label).sort(), [...fixture.options].sort());
    const subjectId = topicSubjects.get(item.topicId);
    assert.ok(subjectId, 'Unknown topic');
    counts.set(subjectId, (counts.get(subjectId) || 0) + 1);
  }
  for (const section of blueprint.sections) assert.equal(counts.get(section.subjectId), section.quota);
}

function checkResult(result, attempt, answers, reason) {
  assert.equal(result.attemptId, attempt.id);
  assert.equal(result.availableMarks, 100);
  assert.equal(result.completionReason, reason);
  assert.equal(result.review.length, 100);
  assert.equal(new Set(result.review.map(row => row.itemId)).size, 100);
  assert.equal(result.objectiveAnswered, answers.size);
  let score = 0;
  for (const item of attempt.items) {
    const review = result.review.find(row => row.itemId === item.id);
    assert.ok(review, 'Missing review item');
    const fixture = byPrompt.get(item.prompt);
    const correct = item.options.find(option => option.label === fixture.options[fixture.correctIndex]).id;
    const submitted = answers.get(item.id) ?? null;
    const earned = submitted === correct ? 1 : 0;
    score += earned;
    assert.equal(review.correctAnswer, correct);
    assert.equal(review.submittedAnswer, submitted);
    assert.equal(review.earnedMarks, earned);
    assert.equal(review.gradingStatus, submitted === null ? 'unanswered' : earned ? 'correct' : 'incorrect');
    assert.ok(review.explanation);
  }
  assert.equal(result.earnedMarks, score);
  assert.equal(result.objectiveCorrect, score);
  return score;
}

let session;
let activeId;
const createdIds = [];
const api = (path, status, options = {}) => request(path, status, { ...options, access: session.accessToken });
async function startMock(blueprintId) {
  const options = { headers: { 'Idempotency-Key': randomUUID() }, body: { blueprintId } };
  const attempt = await api('/attempts/mock', 201, options);
  activeId = attempt.id;
  createdIds.push(attempt.id);
  const replay = await api('/attempts/mock', 201, options);
  assert.equal(replay.id, attempt.id);
  assert.deepEqual(replay.items, attempt.items);
  return attempt;
}

try {
  await request('/attempts/mock', 401, { headers: { 'Idempotency-Key': randomUUID() }, body: { blueprintId: randomUUID() } });
  session = await request('/auth/login', 200, { headers: nativeHeaders, body: { email, password } });
  assert.ok(session.accessToken && session.refreshToken);
  assert.equal((await api('/me', 200)).email, email);
  const variants = await api('/exams/variants', 200);
  const variant = variants.find(row => row.examCode === 'NSCT');
  assert.ok(variant, 'Publish NSCT practice first');
  const subjects = await api(`/exams/variants/${variant.id}/subjects`, 200);
  const blueprints = await api(`/exams/variants/${variant.id}/blueprints`, 200);
  const blueprint = blueprints.find(row => row.name === 'NSCT full mock (DEMO — proposed platform policy)' && row.version === 1);
  assert.ok(blueprint, 'Activate the local mock blueprint first');
  assert.equal(blueprint.durationSeconds, 7200);
  assert.equal(blueprint.isFullLength, true);
  assert.equal(blueprint.retakeLimit, null, 'Test requires unlimited local retakes');
  assert.deepEqual(blueprint.sections.map(section => section.quota).sort((a, b) => a - b), quotas);
  console.log('PASS login and published full mock catalog');

  // First attempt: one correct, one incorrect and 98 unanswered questions.
  const first = await startMock(blueprint.id);
  const path = `/attempts/${first.id}`;
  checkMock(first, blueprint, subjects);
  await api(`${path}/result`, 409);
  await api('/attempts/mock', 409, { headers: { 'Idempotency-Key': randomUUID() }, body: { blueprintId: blueprint.id } });
  await api('/attempts/custom', 409, {
    headers: { 'Idempotency-Key': randomUUID() },
    body: { variantId: variant.id, topicIds: [first.items[0].topicId], difficulty: 'mixed', count: 1, formats: ['single_select'] },
  });
  await api(`/progress/${variant.id}?mode=practice`, 409);
  console.log('PASS 100 questions, all subject quotas, timer values, idempotency and active mock isolation');
  await api(`${path}/answers/${first.items[0].id}`, 400, { method: 'PUT', body: { answer: 'invalid-option' } });
  const answers = new Map();
  for (const [index, item] of first.items.slice(0, 2).entries()) {
    const fixture = byPrompt.get(item.prompt);
    const key = fixture.options[fixture.correctIndex];
    const option = item.options.find(choice => index === 0 ? choice.label === key : choice.label !== key);
    await api(`${path}/answers/${item.id}`, 200, { method: 'PUT', body: { answer: option.id } });
    answers.set(item.id, option.id);
  }
  const saved = await api(path, 200);
  checkMock(saved, blueprint, subjects);
  assert.deepEqual(new Map(saved.savedAnswers.map(row => [row.itemId, row.answer])), answers);
  const result = await api(`${path}/submit`, 200, { method: 'POST' });
  activeId = undefined;
  assert.equal(checkResult(result, first, answers, 'user_submit'), 1);
  assert.deepEqual(await api(`${path}/result`, 200), result);
  assert.deepEqual(await api(`${path}/submit`, 200, { method: 'POST' }), result);
  await api(`${path}/answers/${first.items[0].id}`, 409, { method: 'PUT', body: { answer: first.items[0].options[0].id } });
  console.log('PASS saved answers, manual grading (1/100), immutable results and answer lock');

  // Second attempt: simulated, distinct screen-away events; repeated IDs count once.
  const second = await startMock(blueprint.id);
  checkMock(second, blueprint, subjects);
  const secondPath = `/attempts/${second.id}`;
  const sendEvent = eventId => api(`${secondPath}/integrity-events`, 200, { body: { eventId, type: 'screen_away' } });
  const eventId = randomUUID();
  let state = await sendEvent(eventId);
  assert.equal(state.integrity.countedViolations, 1);
  assert.equal(state.status, 'active');
  state = await sendEvent(eventId);
  assert.equal(state.integrity.countedViolations, 1);
  state = await sendEvent(randomUUID());
  assert.equal(state.integrity.countedViolations, 2);
  assert.equal(state.status, 'active');
  state = await sendEvent(randomUUID());
  assert.equal(state.integrity.countedViolations, 3);
  assert.equal(state.integrity.flagged, true);
  assert.equal(state.status, 'submitted');
  assert.equal(state.completionReason, 'violation_limit');
  activeId = undefined;
  const flagged = await api(`${secondPath}/result`, 200);
  assert.equal(checkResult(flagged, second, new Map(), 'violation_limit'), 0);
  assert.deepEqual(await api(`${secondPath}/submit`, 200, { method: 'POST' }), flagged);
  await api(`${secondPath}/integrity-events`, 409, { body: { eventId: randomUUID(), type: 'screen_away' } });
  const history = await api(`/attempts?variantId=${variant.id}&mode=mock`, 200);
  assert.ok(createdIds.every(id => history.items.some(row => row.attemptId === id)));
  console.log('PASS duplicate-event protection, third-event auto-submit, finalization and history');
  await api('/auth/logout', 200, { headers: nativeHeaders, body: { refreshToken: session.refreshToken } });
  await api('/me', 401);
  session = undefined;
  console.log('PASS logout and revoked access');
  console.log('PASS full NSCT mock HTTP workflow');
} finally {
  // Avoid abandoning an active test mock on failure; only finalize one created here.
  // If cleanup cannot complete, leave the session alone and report the ID.
  if (session && activeId) {
    try { await api(`/attempts/${activeId}/submit`, 200, { method: 'POST' }); activeId = undefined; }
    catch { console.error(`Cleanup failed for test mock ${activeId}. Use the local expiry job after deadline.`); }
  }
  if (session && !activeId) {
    try { await api('/auth/logout', 200, { headers: nativeHeaders, body: { refreshToken: session.refreshToken } }); }
    catch { console.error('Test session cleanup failed. Revoke it locally.'); }
  }
  if (createdIds.length) console.log('Local test attempts retained:', createdIds.join(', '));
}
