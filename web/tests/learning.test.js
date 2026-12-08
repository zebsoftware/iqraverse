import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learningTopics, lessonSummaries, lessonDetail, learningError } from '../lib/learning.js';
import { api } from '../lib/api.js';
const topic = '10000000-0000-4000-8000-000000000001';
const id = '10000000-0000-4000-8000-000000000002';
const subjects = [
  {
    id: 's',
    name: 'Programming',
    topics: [{ id: topic, name: 'Loops', chapterName: 'Control flow' }],
  },
];
const lesson = {
  id,
  topicId: topic,
  code: 'INTRO',
  version: 1,
  sortOrder: 1,
  title: 'Loops',
  summary: 'Repeat operations.',
};
const detail = {
  ...lesson,
  bodyText: 'A loop repeats operations.',
  sourceTitle: 'Original reviewed lesson',
};
test('search matches subject, chapter or topic', () => {
  for (const q of ['programming', 'flow', 'LOOPS', ''])
    assert.equal(learningTopics(subjects, q)[0].subjectId, 's');
  assert.deepEqual(learningTopics(subjects, 'database'), []);
});
test('learning summaries reject wrong scope, duplicates, body and draft data', () => {
  assert.deepEqual(lessonSummaries([lesson], topic), [lesson]);
  assert.deepEqual(lessonSummaries([], topic), []);
  for (const x of [
    { ...lesson, topicId: id },
    { ...lesson, status: 'draft' },
    { ...lesson, version: 0 },
    { ...lesson, summary: '' },
    detail,
  ])
    assert.throws(() => lessonSummaries([x], topic));
  assert.throws(() => lessonSummaries([lesson, lesson], topic));
  assert.throws(() => lessonSummaries({}, topic));
});
test('lesson detail matches selected revision and has text attribution', () => {
  assert.deepEqual(lessonDetail(detail, lesson), detail);
  for (const x of [
    { ...detail, id: topic },
    { ...detail, version: 2 },
    { ...detail, bodyText: '' },
    { ...detail, sourceTitle: '' },
    { ...detail, status: 'draft' },
  ])
    assert.throws(() => lessonDetail(x, lesson));
});
test('secure mock restriction is explained without fallback', () => {
  assert.match(learningError({ status: 409, code: 'ACTIVE_SECURE_MOCK' }), /active secure mock/);
});
test('learning list and read use shared authenticated no-store transport', async () => {
  const original = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url, opts) => {
      urls.push(url);
      assert.equal(opts.headers.Authorization, 'Bearer test');
      assert.equal(opts.cache, 'no-store');
      return new Response(JSON.stringify(url.endsWith('/lessons') ? [] : detail));
    };
    assert.deepEqual(await api.lessons('test', topic), []);
    assert.deepEqual(await api.lesson('test', id), detail);
    assert.deepEqual(urls, [
      '/api/v1/learning/topics/' + topic + '/lessons',
      '/api/v1/learning/lessons/' + id,
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
