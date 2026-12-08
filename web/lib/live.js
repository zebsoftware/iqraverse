export function accountRole(user) {
  return ['admin', 'instructor', 'student'].find((r) => user?.roles?.includes(r));
}
export function scopeTopics(subjects, subject, topic) {
  return subjects
    .filter((s) => subject === 'all' || s.id === subject)
    .flatMap((s) => s.topics)
    .filter((t) => topic === 'all' || t.id === topic);
}
// Validate selected quiz scope and construct the API request; do not generate questions locally.
export function buildQuiz(variant, subjects, subject, topic, difficulty, count) {
  const topicIds = scopeTopics(subjects, subject, topic).map((t) => t.id);
  if (
    !variant?.id ||
    variant.examCode !== 'NSCT' ||
    !topicIds.length ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 100 ||
    !['mixed', 'easy', 'medium', 'hard'].includes(difficulty)
  )
    throw Error('Select a published NSCT topic and a question count from 1 to 100.');
  return { variantId: variant.id, topicIds, difficulty, count, formats: ['single_select'] };
}
export const answersOf = (attempt) =>
  Object.fromEntries((attempt?.savedAnswers || []).map((x) => [x.itemId, x.answer]));
export const optionLabel = (item, id) =>
  id == null ? 'Unanswered' : item?.options?.find((o) => o.id === id)?.label || String(id);
export const historyParams = (variant, cursor) => ({
  variantId: variant.id,
  syllabusVersionId: variant.activeSyllabusId,
  mode: 'practice',
  limit: 20,
  cursor: cursor || undefined,
});
