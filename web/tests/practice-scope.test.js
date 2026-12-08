import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceSubjects, practiceChapters } from '../lib/practice-scope.js';
import { buildQuiz } from '../lib/live.js';
const subjects = [
  {
    id: 's1',
    topics: [
      { id: 't1', chapterName: 'Basics' },
      { id: 't2', chapterName: 'Advanced' },
    ],
  },
  { id: 's2', topics: [{ id: 't3', chapterName: 'Basics' }] },
];
test('practice chapter scope follows selected subject and reaches server payload', () => {
  assert.deepEqual(practiceChapters(subjects, 's1'), ['Basics', 'Advanced']);
  assert.deepEqual(practiceChapters(subjects, 'all'), ['Basics', 'Advanced']);
  const v = { id: 'v', examCode: 'NSCT' };
  assert.deepEqual(
    buildQuiz(v, practiceSubjects(subjects, 'all', 'Basics'), 'all', 'all', 'mixed', 5).topicIds,
    ['t1', 't3']
  );
  assert.deepEqual(
    buildQuiz(v, practiceSubjects(subjects, 's1', 'Advanced'), 's1', 'all', 'mixed', 5).topicIds,
    ['t2']
  );
  assert.throws(() =>
    buildQuiz(v, practiceSubjects(subjects, 's1', 'Advanced'), 's1', 't1', 'mixed', 5)
  );
  assert.throws(() =>
    buildQuiz(v, practiceSubjects(subjects, 's1', 'Missing'), 's1', 'all', 'mixed', 5)
  );
});
