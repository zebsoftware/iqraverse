import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scorePercent,
  recentStats,
  reviewCounts,
  historyScope,
  scopedHistory,
  scopedProgress,
} from '../lib/performance.js';
const v = { id: 'v', activeSyllabusId: 's' };
const r = {
  attemptId: 'a',
  variantId: 'v',
  syllabusVersionId: 's',
  mode: 'mock',
  submittedAt: '2026-11-30T00:00:00Z',
  earnedMarks: 8,
  availableMarks: 10,
};
test('score and empty history never fabricate statistics', () => {
  assert.equal(scorePercent(r), 80);
  assert.equal(scorePercent({ ...r, availableMarks: 0 }), null);
  assert.equal(scorePercent({ ...r, earnedMarks: 11 }), null);
  assert.deepEqual(recentStats([]), { count: 0, average: null, best: null, trend: [] });
});
test('recent score statistics are based on loaded valid records only', () => {
  const s = recentStats([
    r,
    { ...r, attemptId: 'b', earnedMarks: 5, submittedAt: '2026-11-29T00:00:00Z' },
  ]);
  assert.equal(s.average, 65);
  assert.equal(s.best, 80);
  assert.equal(s.trend[0].attemptId, 'b');
});
test('history scope enforces edition and mode', () => {
  assert.deepEqual(historyScope(v, 'mock', 'next'), {
    variantId: 'v',
    syllabusVersionId: 's',
    mode: 'mock',
    limit: 20,
    cursor: 'next',
  });
  assert.equal(scopedHistory({ items: [r], nextCursor: null }, v, 'mock').items.length, 1);
  assert.throws(() => scopedHistory({ items: [r], nextCursor: null }, v, 'practice'));
  assert.throws(() =>
    scopedHistory({ items: [{ ...r, syllabusVersionId: 'old' }], nextCursor: null }, v, 'mock')
  );
});
test('topic data scope and status are validated', () => {
  const p = {
    variantId: 'v',
    syllabusVersionId: 's',
    mode: 'all',
    topics: [{ topicId: 't', accuracy: null, distinctAnswered: 0, status: 'unassessed' }],
  };
  assert.equal(scopedProgress(p, v, 'all'), p);
  assert.throws(() => scopedProgress(p, v, 'mock'));
  assert.throws(() =>
    scopedProgress({ ...p, topics: [{ ...p.topics[0], accuracy: 101 }] }, v, 'all')
  );
});
test('answer counts come from actual grading review', () => {
  assert.deepEqual(
    reviewCounts({
      review: ['correct', 'incorrect', 'unanswered', 'pending_review'].map((gradingStatus) => ({
        gradingStatus,
      })),
    }),
    { correct: 1, incorrect: 1, unanswered: 1, pending_review: 1 }
  );
});
