# NSCT admin staging — local development extension (proposed routes)
Extract into backend. No overwrites or migration. Requires Step 11 persistence, Step 12.8 authentication, and all seven migrations. Based on the prior delivered packages, not a fresh remote checkout.

Add `import { NsctAdminModule } from './admin/nsct-admin.module.js';` to src/app.module.js and add `NsctAdminModule` to its existing imports array. Keep all existing modules. Run `node --test src/admin/nsct-admin.test.mjs`, then `npm.cmd run start:dev`.

Routes (prefix /api/v1):
- GET /admin/nsct/sources — external NSCT source metadata and grouped staging counts; no rights evidence text.
- GET /admin/nsct/records?batchId=<UUID>&limit=25 — metadata only; optional cursor, parserOutcome, reviewStatus. Use nextCursor unchanged with same filter.
- GET /admin/nsct/records/<UUID> — private source payload and review proposal history.
- POST /admin/nsct/records/<UUID>/review-proposals — JSON topicId (actual NSCT topic UUID), difficulty (easy/medium/hard), correctOptionId (A/B/C/D), explanation, notes, expectedRevision (0 initially, then last revision). Explicit human review. Preserves source payload and records reviewer/time; no publication, no rights change. Only valid quarantined records. Up to 20 proposals per record; stale revisions rejected. Does not fix malformed questions or edit prompts/options. No automatic bulk approval. This local audit metadata is not a production tamper-proof audit log.

All routes require bearer authentication, active verified administrator role rechecked in DB, local flag AUTH_LOCAL_HTTP=1, nonproduction environment and loopback peer, and the existing account lock/active-mock guard. Keep server bound to loopback. Do not expose pending-source data through a public proxy. Test roles and active-mock blocking over HTTP before broader use. Source rights remain pending; actual external approval/publication is intentionally not implemented. Original fixture moderation remains in admin-nsct.mjs. No source content is included in this ZIP.

Known auth blocker: user reports 403. `Select-String -Path prisma/test-local-auth.mjs -Pattern 'node:http'` should match the corrected client. If absent, old client is still installed. If present, inspect the error code, server environment flags and loopback binding. No tokens/passwords in chat. Unit tests in package cover inputs, stale revisions, original preservation, role check and list projection; no live NestJS/DB run here.

Git add src/admin src/app.module.js NSCT-ADMIN-NEXT-STEPS.md; inspect staged names; commit and push feature/backend-foundation. Do not add private data or .env.
