const number = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const scorePercent = (r) =>
  number(r?.earnedMarks) &&
  number(r?.availableMarks) &&
  r.availableMarks > 0 &&
  r.earnedMarks <= r.availableMarks
    ? Math.round((100 * r.earnedMarks) / r.availableMarks)
    : null;
export const scoreLabel = (r) => (scorePercent(r) === null ? '—' : `${scorePercent(r)}%`);
export const historyScope = (variant, mode, cursor) => ({
  variantId: variant.id,
  syllabusVersionId: variant.activeSyllabusId,
  mode,
  limit: 20,
  cursor: cursor || undefined,
});
// Validate history records against the selected exam edition and assessment mode.
export function scopedHistory(response, variant, mode) {
  if (
    !Array.isArray(response?.items) ||
    !(response.nextCursor === null || typeof response.nextCursor === 'string')
  )
    throw Error('Invalid history response.');
  if (
    response.items.some(
      (r) =>
        !r.attemptId ||
        r.variantId !== variant.id ||
        r.syllabusVersionId !== variant.activeSyllabusId ||
        r.mode !== mode ||
        !Number.isFinite(Date.parse(r.submittedAt))
    )
  )
    throw Error('History response does not match the selected exam, edition or mode.');
  return response;
}
// Provisional activity is optional and must never replace verified classification.
export const validProvisional = (p) =>
  p != null && Number.isInteger(p.distinctAnswered) && p.distinctAnswered >= 0 &&
  (p.distinctAnswered === 0 ? p.accuracy === null : number(p.accuracy) && p.accuracy <= 100);
export const topicAttempted = (t) =>
  t.distinctAnswered > 0 || (validProvisional(t.provisional) && t.provisional.distinctAnswered > 0);
// Validate the analytics response before displaying topic performance.
export function scopedProgress(p, variant, mode) {
  if (
    p?.variantId !== variant.id ||
    p.syllabusVersionId !== variant.activeSyllabusId ||
    p.mode !== mode ||
    !Array.isArray(p.topics)
  )
    throw Error('Progress response does not match the selected exam, edition or mode.');
  if (
    p.topics.some(
      (t) =>
        !t.topicId ||
        !['weak', 'not_weak', 'insufficient', 'unassessed'].includes(t.status) ||
        !Number.isInteger(t.distinctAnswered) ||
        t.distinctAnswered < 0 ||
        !(t.accuracy === null || (number(t.accuracy) && t.accuracy <= 100)) ||
        (t.provisional !== undefined && !validProvisional(t.provisional))
    )
  )
    throw Error('Invalid topic performance response.');
  return p;
}
// Derive summary and trend statistics only from valid loaded history records.
export function recentStats(records) {
  const valid = records.filter((r) => scorePercent(r) !== null);
  const scored = valid.map(scorePercent);
  return {
    count: records.length,
    average: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
    best: scored.length ? Math.max(...scored) : null,
    trend: [...valid]
      .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt))
      .slice(-8),
  };
}
export function reviewCounts(r) {
  const review = Array.isArray(r?.review) ? r.review : [];
  return Object.fromEntries(
    ['correct', 'incorrect', 'unanswered', 'pending_review'].map((s) => [
      s,
      review.filter((x) => x.gradingStatus === s).length,
    ])
  );
}
export const topicStatus = {
  weak: 'Needs revision',
  not_weak: 'On track',
  insufficient: 'More practice needed',
  unassessed: 'Not assessed',
};
export const completionLabel = (reason) =>
  ({
    user_submit: 'Submitted by student',
    deadline: 'Time expired',
    violation_limit: 'Integrity limit reached',
  })[reason] || 'Not reported';
