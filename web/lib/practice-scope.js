// Derive valid chapter options from the selected subject.
export function practiceChapters(subjects, subject) {
  return [
    ...new Set(
      subjects
        .filter((s) => subject === 'all' || s.id === subject)
        .flatMap((s) => s.topics.map((t) => t.chapterName))
        .filter((c) => typeof c === 'string' && c.trim())
    ),
  ];
}
// Restrict the quiz syllabus scope to the selected chapter when applicable.
export function practiceSubjects(subjects, subject, chapter = '') {
  return subjects
    .filter((s) => subject === 'all' || s.id === subject)
    .map((s) => ({ ...s, topics: s.topics.filter((t) => !chapter || t.chapterName === chapter) }));
}
