import test from 'node:test';
import assert from 'node:assert/strict';
import { syllabusView } from '../lib/syllabus-view.js';
const subjects = [
  {
    id: 'a',
    name: 'Networks',
    topics: [
      { id: '1', name: 'TCP' },
      { id: '2', name: 'UDP' },
    ],
  },
  { id: 'b', name: 'Programming', topics: [{ id: '3', name: 'Loops' }] },
];
const variant = { id: 'v', activeSyllabusId: 'e' };
const progress = {
  variantId: 'v',
  syllabusVersionId: 'e',
  mode: 'practice',
  topics: [
    { topicId: '1', distinctAnswered: 2 },
    { topicId: '2', distinctAnswered: 0 },
    { topicId: '3', distinctAnswered: 0 },
  ],
};
test('syllabus search selects matching subject and keeps original numbering', () => {
  const v = syllabusView(subjects, 'udp', 'b', variant, progress);
  assert.equal(v.current.subject.id, 'a');
  assert.equal(v.current.rows[0].index, 2);
  assert.equal(v.visible.length, 1);
  assert.equal(syllabusView(subjects, 'networks', 'b', variant, progress).current.rows.length, 2);
  assert.equal(syllabusView(subjects, 'no match', 'a', variant, progress).current, null);
});
test('coverage counts unique actual topics, not mastery', () => {
  const v = syllabusView(subjects, '', 'a', variant, {
    ...progress,
    topics: [...progress.topics, { topicId: 'other', distinctAnswered: 9 }],
  });
  assert.equal(v.total, 3);
  assert.equal(v.assessed, 1);
  assert.equal(v.coverage, 33);
});
test('missing or wrong-scope progress is not represented as zero coverage', () => {
  assert.equal(
    syllabusView(subjects, '', 'a', variant, { ...progress, syllabusVersionId: 'other' }).coverage,
    null
  );
  const partial = syllabusView(subjects, '', 'a', variant, {
    ...progress,
    topics: progress.topics.slice(0, 1),
  });
  assert.equal(partial.coverage, null);
  assert.equal(partial.records.get('2'), undefined);
});
