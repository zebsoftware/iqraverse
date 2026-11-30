# Consolidated production release — blocked until evidence passes
This is one review branch, not a parallel backend. Do not deploy intermediate commits to the public service. All nine migrations are candidates until tested and approved; CI uses a disposable PostgreSQL 17 container.
## Release gate
- Review exact commit and green GitHub Actions (fresh DB, migrations, unit/security tests, DB reset concurrency, simulated-mail HTTP auth). CI does not prove real email delivery, edge behavior, assessment HTTP concurrency or content rights.
- Resend: in Dashboard > Domains add a domain the team controls; set required DNS records and verify sending. Use a restricted sending API key and actual mailbox at that domain in AUTH_EMAIL_FROM. onboarding@resend.dev is a test sender only. Do not use it for arbitrary students.
- Inspect Resend Logs and Emails dashboard for requests, sender errors, accepted/sent/delivered/bounced outcomes; server emits account_mail_failed categories and account_mail_accepted, never recipient, token, provider body or key. Missing requests may be ingress denial, account already verified, cooldown or rate-limit. No real sender configuration is claimed.
- Real staging HTTPS test (registration, real inbox, verify, refresh, replay, logout, recovery, transport binding, web proxy if enabled). New recovery routes POST /auth/forgot-password {email}, POST /auth/reset-password {token,password}; 30 min token, 12+ chars new password, revoke all families. All are proposed v3.3 extensions; review before final APK.
- Approved private question manifest with at least 100 eligible, exact quotas; no public test fixtures. Run private release script and reviewed NSCT publication script against staging. Import actual 50 lesson drafts with documented rights and independent approval. Readiness checker must show publishedAndActive true and mockQuotaCoverage true. Current reported eligible count 0.
- Rehearse full practice, 100-item mock, subject results, lesson lock, expiry worker, concurrent mutations and lost-session recovery in staging. Worker is new, not live-tested.
- Document verified TLS ingress boundary, no untrusted private services, reviewed web proxy and security settings. Back up prod DB and test restore. Approval by team for migrations, content and exact release SHA.
- Do not flip current live RAILWAY_HEALTH_ONLY. Current student startup policy deliberately denies live hostname. Removing that gate and defining final release-stage variables requires successful prior gates and explicit review.
## Current staging flags
Use STUDENT-RELEASE-REVIEW.md as baseline (native-review-v1 or reviewed dual-review-v1 with AUTH_WEB_ORIGIN and independent AUTH_WEB_PROXY_SECRET).
Keep AUTH_INGRESS_REVIEWED=0 until verified; RAILWAY_HEALTH_ONLY=1 until staging auth tests can begin; STUDENT_ASSESSMENTS_ENABLED=0 until content and assessment tests.
## Current live flags
NODE_ENV=production
RAILWAY_HEALTH_ONLY=1
AUTH_LOCAL_HTTP=0
AUTH_LOCAL_NATIVE=0
DATABASE_URL and JWT_ACCESS_SECRET as already configured
PORT supplied by Railway.
No final live activation instructions until the code and real release evidence support them.
