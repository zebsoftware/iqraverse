# NSCT Learning API — proposed extension, not yet part of the canonical contract

Web UI uses the existing published syllabus API, then requests the selected topic's published lessons. Azmat and Anwar must agree to this proposed endpoint before merging or release. No backend changes are included here.

GET /api/v1/exams/variants/{variantId}/topics/{topicId}/lessons?syllabusVersionId={editionId}

Bearer token required. Return 200 with an array (empty if no published lessons). Each record:
- id: UUID, immutable published lesson revision identifier
- topicId: UUID, must match request
- syllabusVersionId: UUID, must match request
- status: "published"
- title: nonempty plain text
- body: nonempty plain text, supports paragraphs and code as text
- sourceTitle: nonempty plain text, approved source attribution

Backend verifies authenticated student, topic/variant/edition relationship, publication state, rights, and approved resource version. Never return drafts, rejected or restricted content. Reject access during active secure mock server-side (403 with stable error code). Use private/no-store responses; enforce authorization regardless of client UI. 401 unauthenticated; 404 nonexistent/unpublished scope; 403 secure mock or unauthorized access. No synthetic fallback. For future source links, agree an explicit safe URL schema. Tests: wrong edition, wrong topic, draft resource, active mock, normal access, empty topic, and unauthenticated access.

This is independent preparation, not an instructor course. The canonical API contract is unchanged until team approval.
