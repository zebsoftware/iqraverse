# One consolidated production release
Existing Railway production backend and existing PostgreSQL only. No new environments or production fixtures. This operator tool does not deploy, change Railway variables or assert human reviews. Run in the deployed backend runtime (root /backend), with the private plan and reviewed manifests securely available as files. Never put private content, keys, or approval records in the public Git repository. If content already exists, arrays can be empty; the readiness inventory reads existing records. Do not claim approval just because a manifest exists.
## Private plan
Use a private JSON file (not committed). Each file path is relative to the plan directory or absolute, and each sha256 is the hash of the exact reviewed bytes. Reviewers must be real existing verified active administrators. All evidence references must identify actual records; placeholders are not approvals.
```json
{
  "version": 1,
  "operatorEmail": "existing-verified-admin@example.invalid",
  "backupReference": "actual backup and restore record",
  "ciReference": "actual successful CI run for deployed commit",
  "ingress": {"reference":"actual ingress review record","privateNetworkTrusted":true,"noPublicDatabase":true,"forwardingReviewed":true},
  "mail": {"reference":"actual permitted inbox delivery record","permittedInboxDelivery":true,"permittedRecipient":"actual Resend account inbox"},
  "syllabusApproval": null,
  "blueprintApproval": null,
  "mockRecoveryApproval": null,
  "questions": [],
  "learningSources": [],
  "learningBatches": []
}
```
Replace placeholders with real evidence. Set syllabusApproval to real Annexure A review reference when approved; blueprintApproval to actual reviewed 100-item/120-minute evidence, labeled platform scoring +1/0/0; otherwise null. Question entry: {file,sha256} for private release manifest documented in release-private-nsct.mjs. Source entry: {file,sha256,operatorEmail} for authorized learning source manifest. Learning entry: {file,sha256,ownerEmail,reviewerEmail,reviewNotes,allLessonsHumanReviewed:true} for a batch containing only independently human-reviewed lessons, with documented per-lesson review in reviewNotes/evidence. Owner and reviewer must differ. Unreviewed drafts must not be included. The script validates hashes and exact stored lesson content before approval; existing matching published lessons can be retried without rewriting. Separate sources should be registered before lesson batches. No fake test records.
## One execution
Confirm exact CI green, backup/restore, existing production network isolation, no public database TCP proxy, actual inbox delivery. Team-only with onboarding@resend.dev requires permittedInboxDelivery=true and permittedRecipient matching RESEND_TEST_RECIPIENT exactly; no custom-domain verification needed. Public mode instead requires verifiedDomain=true and independentInboxDelivery=true, with AUTH_EMAIL_DOMAIN_VERIFIED=1 and verified sender. The runtime registration mode is preserved. Railway documents public edge forwarding header overwrite; private network requests bypass edge, so confirm trusted services in that environment. The script makes real TLS health, HTTP redirect/rejection with forged header (no credentials), and admin-denial probes. It cannot independently observe backend forwarded headers or inspect Railway project network settings. Evidence attestations are operator responsibility.
Keep RAILWAY_HEALTH_ONLY=1 for publication. With the selected team-only or public mode variables in VIVA-PRODUCTION-CONTRACT.md configured (verified sender, independent secrets, correct host/stage, existing database), run:
```sh
node prisma/consolidated-production-release.mjs --apply /private/approved-release.json --confirm-reviewed-production-release
```
Read-only preflight available with --check instead of --apply and no confirmation flag. No repeated per-lesson commands needed. The apply command checks prerequisites, validates private manifests, publishes syllabus with approval, imports questions, registers learning sources, stages and publishes approved lessons, checks quota coverage and publishes the blueprint when supplied approval and exact quotas allow, then emits a single activation object. Steps are individually transactional; if a later step fails, previous commits are retained and no activation object is emitted. Fix the specific issue privately, rerun idempotently. The script never creates admin users, marks emails verified manually, clears tables, resets migrations, modifies existing Railway variables, or manufactures approval evidence. It will not publish unreviewed content.
Copy the resulting activation object values into Railway Variables in one batch on the existing backend, retain existing secrets/database and other configuration. No new migration. Catalog requires published active canonical syllabus, learning at least one approved published lesson, practice at least one eligible approved private question (per-topic shortages still return 409). Full mock is enabled only if exact quotas and published blueprint are present and mockRecoveryApproval contains the actual team review reference for the audited recovery policy (see VIVA-PRODUCTION-CONTRACT.md). No new migration is required. Review actual test evidence and operator assertions before public activation. See VIVA-PRODUCTION-CONTRACT.md for native/web transport and other variables. No dummy data.
