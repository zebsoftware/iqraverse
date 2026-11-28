# Step 12.15 — Full NSCT mock HTTP integration

This is a new local-only integration test. No migration, module wiring, or existing file replacement. It deliberately persists two test mock attempts and their grades on `student@example.com`. Do not use a real student account or run another mock concurrently. Both original fixture files must exist, and the full mock must use exactly those 100 reviewed development questions. The third-party bank stays quarantined.

## Activate the existing blueprint (PowerShell)

With Docker running and NestJS stopped, run `node prisma/nsct-publication.mjs status`. Proceed only if `eligible` is 100 and `mockQuotaReady` is true. If the blueprint is already published, skip activation. Otherwise, the following statement records your local policy choice when you execute it; it is not official NSCT evidence.

```powershell
$p = "$env:USERPROFILE\nsct-private"
New-Item -ItemType Directory -Force $p | Out-Null
"Local IqraVerse development only: I accept a proposed 100-question, 120-minute mock with +1/0/0 scoring, three counted screen-away events and a three-second client grace. Not official NSCT policy or release approval." | Set-Content "$p\local-mock-policy.txt"
node prisma/nsct-local-review.mjs enable-mock user@example.com "$p\local-mock-policy.txt" --confirm-local
```

Keep policy evidence and secrets out of Git. If the activation fails, do not bypass its checks.

## Run the test

Start NestJS with `npm.cmd run start:dev`. In a second backend terminal:

```powershell
$cred = Get-Credential -UserName 'student@example.com' -Message 'Enter local test password'
$env:IQRAVERSE_TEST_PASSWORD = $cred.GetNetworkCredential().Password
try { node prisma/test-nsct-mock-http.mjs student@example.com --confirm-local } finally { Remove-Item Env:IQRAVERSE_TEST_PASSWORD -ErrorAction SilentlyContinue; Remove-Variable cred -ErrorAction SilentlyContinue }
```

The script uses Node HTTP (not fetch), checks public question shape, matches the exact original fixture bank, verifies all subject quotas and 7200-second deadline values, exercises answer saving, invalid answers, duplicate starts, blocked practice/progress, manual grading (one correct, one wrong, 98 skipped), and a second mock with duplicate and distinct simulated integrity events. Three counted events finalize the second attempt. The script checks results/history before logout because mock history is session-family restricted. Attempts remain stored. Cleanup tries to submit only a known active test attempt and revoke its session. If the server fails after creating a mock but before returning its ID, an active mock may remain; do not delete or reset real data. The existing `prisma/expire-mocks.mjs` maintenance job can finalize expired attempts after their actual deadline. Report errors before retrying.

## Limitations

The script checks server timestamps and event semantics, not two-hour elapsed expiry or actual browser/mobile screen detection. Earlier database rollback tests covered expiry. Full session recovery, independent content certification, a larger randomized bank, rate limiting and production security remain open. The older one-question practice E2E assumes TCP is the only eligible item in that topic; after expansion, that assertion may no longer hold. The new test is syntax checked against the supplied source files but not executed against your live NestJS/PostgreSQL instance.

## Commit after success

```powershell
git add prisma/test-nsct-mock-http.mjs NSCT-MOCK-HTTP-NEXT-STEPS.md
git --no-pager diff --cached --name-only
git commit -m "test: full NSCT mock HTTP workflow"
git push origin feature/backend-foundation
```
