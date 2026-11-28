# Original NSCT batch approval (local development)

The assistant reviewed the content, keys, explanations and seeded topic mappings of the original v1/v2 fixtures. This is AI-assisted review, not independent expert certification. Difficulty labels remain provisional. This script requires the local operator's explicit acceptance, and records that fact for each new moderation decision.

1. Extract the ZIP into backend/. Existing fixture files are not replaced.
2. If v2 has not been staged, run `node prisma/stage-original-nsct-v2.mjs --apply user@example.com --confirm-local`.
3. With the API stopped and Docker running, run `node --test prisma/approve-original-nsct.test.mjs`.
4. Run `node prisma/approve-original-nsct.mjs user@example.com --confirm-local`.
5. Run `node prisma/nsct-publication.mjs status`.

The batch command validates the exact reviewed fixture hashes and database source hashes, records and topics, admin identity, local DB and duplicate protection. It authorizes pending original sources and creates approved versions and moderation entries atomically. Already-approved matching records are retained. Rejected, missing, duplicate or altered records cause rollback. It does not touch external sources or enable mock publication. No migration is needed. Unit tests cover validation, not a live Prisma/PostgreSQL transaction. Keep production deployments separate from these local fixtures.
