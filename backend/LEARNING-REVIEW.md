# Curriculum learning — proposed v3.3 extension
Single authoritative NestJS backend, same Prisma schema and topic UUIDs. No new authentication service, database or deployment.
Scope: independent curriculum text lessons only. Courses, enrollments, lesson progress, upload assets and AI indexing are out of this slice.

## HTTP proposal
All paths use /api/v1. Bearer access token via existing ExamsGuard; server rechecks current session and account-wide active mock inside the shared owner-lock transaction.
- GET /learning/topics/{topicId}/lessons returns array of {id,topicId,code,version,sortOrder,title,summary}. Published active syllabus only; no draft data or body in listing.
- GET /learning/lessons/{lessonId} returns those fields plus bodyText and sourceTitle.
- Errors: 400 VALIDATION_ERROR; 401 UNAUTHENTICATED; 404 NOT_FOUND (including hidden content); 409 ACTIVE_SECURE_MOCK. A different session of the same account cannot evade this restriction.
- Render bodyText as text (or a separately reviewed safe Markdown renderer); never inject raw HTML. No public textbook/PDF URLs or private storage keys. Do not cache lesson responses; local middleware already uses no-store. Student API routes remain unavailable while Railway health-only mode is active.
- Contract extension is proposed, not part of the existing v3.3 OpenAPI. Team review needed before frontend implementation. Current list is per topic, not paginated; reconsider if topic collections grow.

## Private content preparation
Use JSON UTF-8, outside Git, with edition annexure-a-v1 and lessons array. Each row:
```json
{
  "topicCode": "OS-01",
  "code": "INTRO",
  "version": 1,
  "sortOrder": 1,
  "title": "Lesson title",
  "summary": "Short objective",
  "bodyText": "Replace with original, authorized educational text.",
  "sourceCode": "NSCT_LESSON_AUTHOR",
  "sourceVersion": 1
}
```
Do not import textbook PDFs or copied excerpts merely because they are reference books. Record bibliographic attribution and rights for the actual lesson text, and obtain permission where necessary.
Draft import requires an existing authorized source and a verified active admin operator. Source registration accepts private JSON {code,version,title,rightsEvidence} and explicit --confirm-rights only after real permission review. Source rights evidence is never a public DTO.
From backend on a disposable database with candidate migrations applied:
```
node prisma/manage-learning.mjs --self-test
node --test src/security/study-access.test.mjs
node prisma/manage-learning.mjs --check /private/lessons.json
```
For an authorized operator, set LEARNING_OPERATOR_EMAIL privately (verified active admin), then:
```
node prisma/manage-learning.mjs --register-source /private/source.json --confirm-rights
node prisma/manage-learning.mjs --apply /private/lessons.json --confirm-rights
```
No automatic publication. For each lesson, independent verified admin (not resource owner) sets LEARNING_OPERATOR_EMAIL and LEARNING_REVIEW_NOTES privately after review, then:
```
node prisma/manage-learning.mjs --publish LESSON_UUID --confirm-human-reviewed
```
Publication requires active published syllabus, reviewed source rights, checksum, and a distinct content reviewer. Old published lesson revision is archived atomically, not overwritten. Re-import of identical version is idempotent. Revoked source rights hide the linked lesson immediately on subsequent reads.
No actual private content is in this repository. No production schema or Railway config changed. Seventh/eighth migrations must be rehearsed together and reviewed. Unit tests are mock-based; real PostgreSQL constraints, concurrent mock/lesson requests, auth and HTTP tests remain release gates. Cached/offline lesson material and other accounts cannot be fully controlled by server policy.
