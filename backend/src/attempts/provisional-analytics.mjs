import { provisionalEnabled, provisionalWhere, provisionalTrail, provisionalEligible } from './provisional-bank.mjs';
import { topicPerformance } from './analytics-core.mjs';

// Provisional activity is deliberately separate from approved performance.
// Use finalized, graded attempt snapshots and revalidate the exact bank trail.
export async function provisionalProgress(tx, userId, variantId, syllabusVersionId, mode, topics) {
  if (!provisionalEnabled() || !['practice', 'mock', 'all'].includes(mode)) return null;
  const rows = await tx.$queryRaw`
    SELECT DISTINCT ON (i.topic_id,i.question_id)
      i.topic_id AS "topicId", i.question_id AS "questionId",
      i.question_version_id AS "versionId", ans.is_correct AS "isCorrect"
    FROM attempt_items i
    JOIN attempts a ON a.id=i.attempt_id
    JOIN attempt_answers ans ON ans.item_id=i.id
    JOIN question_versions qv ON qv.id=i.question_version_id AND qv.question_id=i.question_id
    JOIN sources src ON src.id=qv.source_id
    JOIN questions q ON q.id=i.question_id AND q.topic_id=i.topic_id
    JOIN topics t ON t.id=i.topic_id
    JOIN chapters c ON c.id=t.chapter_id
    JOIN subjects s ON s.id=c.subject_id
    WHERE a.user_id=${userId}::uuid AND a.variant_id=${variantId}::uuid
      AND a.syllabus_version_id=${syllabusVersionId}::uuid AND s.syllabus_version_id=a.syllabus_version_id
      AND a.status::text IN ('submitted','expired') AND a.submitted_at IS NOT NULL AND a.earned_marks IS NOT NULL
      AND ans.is_correct IS NOT NULL AND ans.earned_marks IS NOT NULL
      AND i.presentation->>'contentQuality'='provisional'
      AND qv.status::text='draft' AND qv.version=1 AND qv.is_current=false
      AND qv.format::text='single_select' AND q.scope::text='platform'
      AND src.rights_status::text='authorized'
      AND src.reviewed_at IS NOT NULL AND src.reviewed_by_id IS NOT NULL AND length(trim(src.rights_evidence))>0
      AND ((${mode}='all' AND a.mode::text IN ('practice','mock')) OR a.mode::text=${mode})
    ORDER BY i.topic_id,i.question_id,a.submitted_at DESC,ans.saved_at DESC,i.id DESC`;
  const ids = [...new Set(rows.map(r => r.versionId))];
  const eligible = new Map();
  // Limit query parameter counts; never return question content to the client.
  for (let offset = 0; offset < ids.length; offset += 500) {
    const versions = await tx.questionVersion.findMany({
      where: { ...provisionalWhere, id: { in: ids.slice(offset, offset + 500) },
        format: 'single_select', question: { scope: 'platform', topic: { chapter: { subject: { syllabusVersionId } } } } },
      include: { source: true, question: true, stagingRecords: provisionalTrail },
    });
    for (const v of versions) if (provisionalEligible(v)) eligible.set(v.id, v);
  }
  const checked = rows.filter(r => {
    const v = eligible.get(r.versionId);
    return v && v.questionId === r.questionId && v.question.topicId === r.topicId;
  });
  return new Map(topicPerformance(topics, checked).map(t => [t.topicId, {
    distinctAnswered: t.distinctAnswered, accuracy: t.accuracy,
  }]));
}
