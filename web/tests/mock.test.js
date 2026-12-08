import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../lib/api.js';
import {
  eligibleBlueprints,
  questionCount,
  clockSnapshot,
  secondsLeft,
  timerLabel,
  excursionTracker,
  validateMock,
} from '../lib/mock.js';
const variant = { id: 'v', activeSyllabusId: 's' };
const policy = { required: true, version: 'secure-v1', graceSeconds: 3, violationLimit: 3 };
const b = {
  id: 'b',
  syllabusVersionId: 's',
  integrityPolicy: policy,
  durationSeconds: 7200,
  sections: [
    { quota: 20, formats: ['single_select'] },
    { quota: 80, formats: ['single_select'] },
  ],
};
test('only scoped secure timed blueprints, server quota counts', () => {
  assert.deepEqual(
    eligibleBlueprints(
      [b, { ...b, syllabusVersionId: 'x' }, { ...b, integrityPolicy: { required: false } }],
      variant
    ),
    [b]
  );
  assert.equal(questionCount(b), 100);
  assert.throws(() => eligibleBlueprints({}, variant));
});
test('countdown uses server snapshot and elapsed monotonic time', () => {
  const c = clockSnapshot(
    { serverTime: '2026-01-01T00:00:00Z', deadlineAt: '2026-01-01T02:00:00Z' },
    500
  );
  assert.equal(secondsLeft(c, 500), 7200);
  assert.equal(secondsLeft(c, 1500), 7199);
  assert.equal(secondsLeft(c, 9000000), 0);
  assert.equal(timerLabel(7200), '02:00:00');
  assert.throws(() => clockSnapshot({}, 0));
});
test('coalesce hidden/fullscreen signals, ignore short excursion, rearm on return', () => {
  let i = 0;
  const t = excursionTracker(3000, () => `e${++i}`);
  assert.equal(t(true, 0), null);
  assert.equal(t(false, 2999), null);
  assert.equal(t(true, 4000), null);
  assert.equal(t(true, 5000), null);
  assert.equal(t(true, 7000), 'e1');
  assert.equal(t(true, 10000), null);
  assert.equal(t(false, 10001), null);
  assert.equal(t(true, 11000), null);
  assert.equal(t(false, 15000), 'e2');
});
test('mock validates attempt scope and integrity policy', () => {
  const a = {
    id: 'a',
    mode: 'mock',
    variantId: 'v',
    syllabusVersionId: 's',
    blueprintId: 'b',
    status: 'active',
    items: [{}],
    savedAnswers: [],
    integrity: { policy, countedViolations: 0 },
  };
  assert.equal(validateMock(a, variant, 'b'), a);
  assert.throws(() => validateMock({ ...a, mode: 'practice' }, variant, 'b'));
  assert.throws(() => validateMock(a, variant, 'other'));
  assert.throws(() =>
    validateMock({ ...a, integrity: { policy: { required: false } } }, variant, 'b')
  );
});
test('mock requests follow shared contract, event retry reuses ID', async () => {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return new Response('{}');
  };
  await api.blueprints('token', 'v', 's');
  await api.mock('token', 'b', 'same-key');
  await api.integrity('token', 'a', 'same-event');
  await api.integrity('token', 'a', 'same-event');
  assert.equal(calls[0].url, '/api/v1/exams/variants/v/blueprints?syllabusVersionId=s');
  assert.equal(calls[1].url, '/api/v1/attempts/mock');
  assert.equal(calls[1].opts.headers['Idempotency-Key'], 'same-key');
  assert.deepEqual(JSON.parse(calls[1].opts.body), { blueprintId: 'b' });
  assert.equal(calls[2].url, '/api/v1/attempts/a/integrity-events');
  assert.deepEqual(JSON.parse(calls[2].opts.body), { eventId: 'same-event', type: 'screen_away' });
  assert.equal(calls[2].opts.body, calls[3].opts.body);
});
