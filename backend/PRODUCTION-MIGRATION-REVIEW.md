# Production auth/mock migration review
This review branch is intentionally separate from Railway's deployed feature/backend-foundation.
Do not merge or deploy until the team reviews v3.3 schema/transport and a disposable PostgreSQL rehearsal passes.
Existing six migration directories remain unchanged.
- Seventh candidate introduces session transport, versioned blueprints/sections, integrity events and audit events.
- Does not bind old sessions, create test accounts, approve questions, or publish a blueprint.
- Current production remains health-only. Do not disable that gate.
- Prisma schema and SQL need real Prisma validate/generate and migrate deployment, followed by schema drift review and PostgreSQL constraint tests; these have not been run here.
- The checked-in review SQL is historical design material, not an additional migration.
- No answer keys or private review manifest should be committed.
