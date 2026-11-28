# Step 12.13 — Original NSCT development bank expansion

This additive package contains 90 newly authored AI-generated development MCQs, a local staging script and six offline structural tests. It uses the existing seeded 149-topic curriculum. It does not modify original v1 fixtures, third-party records, approved versions, exam availability, or mock publication. No new migration is required.

## Files

- `prisma/fixtures/nsct-original-v2.json`: question, four options, zero-based correctIndex, explanation, topic code, difficulty and stable record ID.
- `prisma/stage-original-nsct-v2.mjs`: validates the fixtures, checks the local database and active administrator, creates a separate source version and stages records in one transaction.
- `prisma/stage-original-nsct-v2.test.mjs`: offline structural validation tests.

## Run from backend/ with local Docker PostgreSQL running

```powershell
node --test prisma/stage-original-nsct-v2.test.mjs
node prisma/stage-original-nsct-v2.mjs --check
node prisma/stage-original-nsct-v2.mjs --apply user@example.com --confirm-local
```

Expected: 90 staged, 90 valid if no exact duplicates exist in the database, 0 published. Re-running returns the existing batch ID. No passwords are printed. All new records initially remain quarantined.

## Review workflow (trusted local operator only)

The existing `admin-nsct.mjs` supports original fixture versions, including v2. After verifying the new source is the original generated fixture, record your actual decision on its use for local testing (not a claim of third-party permissions):

```powershell
$data = node prisma/admin-nsct.mjs list user@example.com | ConvertFrom-Json
$source = $data.sources | Where-Object { $_.code -eq 'NSCT_ORIGINAL_FIXTURE' -and $_.version -eq 2 }
$p = "$env:USERPROFILE\nsct-private"
New-Item -ItemType Directory -Force $p | Out-Null
```

Write your own source-use evidence to `$p\original-v2-rights.txt` and then run:

```powershell
node prisma/admin-nsct.mjs authorize-source user@example.com $source.id $source.checksum "$p\original-v2-rights.txt"
$data = node prisma/admin-nsct.mjs list user@example.com | ConvertFrom-Json
$q = $data.records | Where-Object { $_.sourceRecordId -eq 'ORIG-011' }
$q.payload | ConvertTo-Json -Depth 10
```

Compare the corresponding JSON fixture to the staging payload. Verify the key, options, explanation, topic and difficulty. If correct, write the specific review findings in `$p\review-notes-v2.txt` and run:

```powershell
node prisma/admin-nsct.mjs review user@example.com $q.id approve "$p\review-notes-v2.txt"
node prisma/nsct-publication.mjs status
```

Repeat individual review for other eligible pending records, including the nine remaining v1 records. Reject incorrect items with specific notes rather than editing the fixed fixture after import. Do not approve duplicates or quarantined third-party data. The original admin list is capped at 100 records; the known ten original plus ninety new records fit this cap. If more original records exist, use the admin pagination workflow rather than assuming the list is exhaustive.

With all 100 original items individually approved and no duplicates, subject counts should match the proposed 100-question mock quotas. This is only a development bank, not an official exam or a production-ready bank; it offers limited variation and coverage. Quota readiness does not publish the draft mock blueprint. A separate local full mock integration test and explicit activation policy are needed. The prior end-to-end practice test must also be executed; passing HTTP smoke tests alone does not establish that workflow.

## Commit

```powershell
git add prisma/fixtures/nsct-original-v2.json prisma/stage-original-nsct-v2.mjs prisma/stage-original-nsct-v2.test.mjs NSCT-EXPANSION-NEXT-STEPS.md
git --no-pager diff --cached --name-only
git commit -m "feat: expand original NSCT development question bank"
git push origin feature/backend-foundation
```

Do not commit .env, private review files, or the third-party PDF/JSON. Offline validation does not verify factual accuracy or real PostgreSQL execution. Existing pg deprecation warnings in earlier scripts are separate and remain unresolved.
