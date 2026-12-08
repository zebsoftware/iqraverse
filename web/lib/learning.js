// Proposed v3.3 learning extension from backend commit 0f3eae2.
export function learningTopics(subjects, search = '') {
  const q = search.trim().toLowerCase();
  return subjects
    .flatMap((s) => s.topics.map((t) => ({ ...t, subjectId: s.id, subjectName: s.name })))
    .filter((t) =>
      [t.name, t.chapterName, t.subjectName].some((x) =>
        String(x || '')
          .toLowerCase()
          .includes(q)
      )
    );
}
const nonempty = (x) => typeof x === 'string' && x.trim().length > 0;
const uuid = (x) =>
  typeof x === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const keys = ['id', 'topicId', 'code', 'version', 'sortOrder', 'title', 'summary'];
function valid(x, topicId) {
  return (
    x &&
    uuid(x.id) &&
    uuid(x.topicId) &&
    x.topicId === topicId &&
    nonempty(x.code) &&
    Number.isSafeInteger(x.version) &&
    x.version > 0 &&
    Number.isSafeInteger(x.sortOrder) &&
    x.sortOrder >= 0 &&
    nonempty(x.title) &&
    nonempty(x.summary)
  );
}
// Validate published lesson summaries for the requested topic.
export function lessonSummaries(data, topicId) {
  if (!Array.isArray(data)) throw Error('Invalid learning material response.');
  const ids = new Set();
  return data.map((x) => {
    if (!valid(x, topicId) || ids.has(x.id) || Object.keys(x).some((k) => !keys.includes(k)))
      throw Error('Invalid lesson summary for this topic.');
    ids.add(x.id);
    return Object.fromEntries(keys.map((k) => [k, x[k]]));
  });
}
// Validate lesson detail against the selected revision before rendering it.
export function lessonDetail(data, expected) {
  if (
    !expected ||
    !valid(data, expected.topicId) ||
    !keys.every((k) => data[k] === expected[k]) ||
    !nonempty(data.bodyText) ||
    !nonempty(data.sourceTitle) ||
    Object.keys(data).some((k) => ![...keys, 'bodyText', 'sourceTitle'].includes(k))
  ) {
    throw Error('Lesson changed or is not available for this topic. Reload lessons.');
  }
  return { ...expected, bodyText: data.bodyText, sourceTitle: data.sourceTitle };
}
export function learningError(e) {
  if (e?.status === 409 && e.code === 'ACTIVE_SECURE_MOCK')
    return 'Learning is unavailable during an active secure mock. Finish the mock before studying.';
  if (e?.status === 404) return 'This learning material is not currently published or available.';
  return e?.message || 'Could not load learning material.';
}
