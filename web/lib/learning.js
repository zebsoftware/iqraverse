// Proposed v3.3 extension; never substitute local content for an API failure.
export function learningTopics(subjects, search = '') {
  const q = search.trim().toLowerCase();
  return subjects.flatMap(s => s.topics.map(t => ({...t, subjectId:s.id, subjectName:s.name})))
    .filter(t => [t.name,t.chapterName,t.subjectName].some(x => String(x||'').toLowerCase().includes(q)));
}
export function approvedLessons(data, topicId, edition) {
  if (!Array.isArray(data)) throw Error('Invalid learning material response.');
  const ids = new Set();
  for (const x of data) {
    if (!x || x.topicId!==topicId || x.syllabusVersionId!==edition || x.status!=='published' ||
        typeof x.id!=='string' || !x.id || ids.has(x.id) ||
        !['title','body','sourceTitle'].every(k=>typeof x[k]==='string' && x[k].trim())) {
      throw Error('Learning material response is not a published lesson for this topic.');
    }
    ids.add(x.id);
  }
  return data;
}
