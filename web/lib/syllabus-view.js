// Build a view of the selected syllabus; never infer mastery from assessment coverage.
// Keep search, original topic numbering and assessment coverage derived from scoped data.
import { topicAttempted } from './performance.js';

export function syllabusView(subjects, query, preferredSubject, variant, progress) {
  const q = query.trim().toLowerCase();
  const matches = (value) =>
    String(value ?? '')
      .toLowerCase()
      .includes(q);
  const allIds = new Set(subjects.flatMap((s) => s.topics.map((t) => t.id)));
  const visible = subjects
    .map((s) => ({
      subject: s,
      rows: s.topics
        .map((topic, index) => ({ topic, index: index + 1 }))
        .filter(({ topic }) => !q || matches(s.name) || matches(topic.name)),
    }))
    .filter((s) => !q || matches(s.subject.name) || s.rows.length > 0);
  const current = visible.find((s) => s.subject.id === preferredSubject) || visible[0] || null;
  const records = new Map();
  if (
    progress?.variantId === variant.id &&
    progress?.syllabusVersionId === variant.activeSyllabusId &&
    Array.isArray(progress.topics)
  ) {
    for (const row of progress.topics) {
      if (
        allIds.has(row.topicId) &&
        Number.isInteger(row.distinctAnswered) &&
        row.distinctAnswered >= 0
      )
        records.set(row.topicId, topicAttempted(row) ? Math.max(1, row.distinctAnswered) : 0);
    }
  }
  const assessed = [...records.values()].filter((n) => n > 0).length;
  const total = allIds.size;
  const complete = total > 0 && records.size === total;
  return {
    visible,
    current,
    total,
    assessed,
    coverage: complete ? Math.round((100 * assessed) / total) : null,
    records,
  };
}
