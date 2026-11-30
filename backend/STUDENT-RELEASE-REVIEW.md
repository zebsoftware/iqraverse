# Student API release candidate — native and browser staging review

Browser extension: see [WEB-AUTH-REVIEW.md](WEB-AUTH-REVIEW.md) for the dual-review configuration, exact proxy requirements and email contracts. Native-only mode remains available. The following original native instructions apply to native-review-v1.
Branch review/production-auth-mock. Existing feature/backend-foundation Railway deployment must remain RAILWAY_HEALTH_ONLY=1.
This candidate is not production approved. It rejects the current live hostname. Do not merge until the migration and security gates pass.

## Proposed contract (review before integration)
Flutter sends X-IqraVerse-Client: native and Content-Type: application/json on auth POST requests. No Origin, Cookie or Sec-Fetch-* headers. This is a transport convention, not device attestation. Use platform secure storage for refresh token, in-memory access token, single-flight refresh, TLS verification, no token logs.
POST /auth/register {email,password,displayName} -> 201 User, verification delivered to inbox; unverified account cannot log in.
POST /auth/verify-email {token} -> 200 Message, one-time 64-hex token from real email, expires in 1 hour.
POST /auth/resend-verification {email} -> 200 generic Message. Cooldown plus persistent budgets. Failed delivery leaves account unverified. If register returns 503 after creating account, use resend. No verification token is returned.
POST /auth/login {email,password} -> 200 Session, 900-second access JWT, rotating refresh token (native only).
POST /auth/refresh {refreshToken} -> 200 Session, same family, reuse revokes family.
POST /auth/logout {refreshToken} + bearer -> 200 Message, revokes family; access expiry logout/recovery contract still pending (refresh first when appropriate).
GET /me + bearer -> User.
Only exclusively student-role accounts accepted by production AuthService. Admin/instructor and local-only controllers are excluded in StudentReviewAppModule.
Browser integration is not enabled here: reviewed same-origin web proxy, HttpOnly Secure SameSite cookies, CSRF, transport binding, and tests remain mandatory. Password recovery remains to be implemented/reviewed.

## Staging service (not current live service)
Create a separate Railway environment with a disposable PostgreSQL DB, no public DB/TCP proxy, no other untrusted services sharing its private network. Verify ingress TLS enforcement, that edge replaces rather than accepts spoofed forwarding headers, and actual Host header format. Set AUTH_INGRESS_REVIEWED=1 only after documenting these checks; the app intentionally does not trust proxy for client IP. Direct private calls are not independently authenticated by forwarded headers; network isolation is essential. Do not enable HTTP public access if it forwards credentials without redirect.
Required variables after actual review:
NODE_ENV=production
RAILWAY_HEALTH_ONLY=0
STUDENT_API_STAGE=native-review-v1
AUTH_INGRESS_REVIEWED=1
AUTH_LOCAL_HTTP=0
AUTH_LOCAL_NATIVE=0
AUTH_PUBLIC_HOST=<staging-service>.up.railway.app
DATABASE_URL=${{Postgres.DATABASE_URL}}
JWT_ACCESS_SECRET=<64 hex random characters>
AUTH_RATE_SECRET=<different 64 hex random characters>
RESEND_API_KEY=<server-only restricted sending key>
AUTH_EMAIL_FROM=<verified sender mailbox>
STUDENT_ASSESSMENTS_ENABLED=0
PORT=Railway-managed
Use independent secrets generated via node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))".
Resend is a proposed provider choice, not an existing team account. Verify sender domain and delivery. Never share keys.
Build npm ci --include=dev && npx prisma generate; pre-deploy npx prisma migrate deploy; start npm start; health /api/v1/health.
Rehearse all nine candidate migrations in disposable PostgreSQL before running them in staging. Seed roles with node prisma/seed.mjs and draft syllabus with node prisma/seed-nsct.mjs once.
Local tests: node --test src/auth/student-release-policy.test.mjs
From a trusted computer set STUDENT_TEST_BASE_URL (https://<staging-host>/api/v1), STUDENT_TEST_EMAIL (real controlled inbox), STUDENT_TEST_PASSWORD (unique >=16 chars). Run node prisma/test-student-staging-https.mjs --register --confirm-staging. Read the actual email, set STUDENT_TEST_VERIFICATION_TOKEN privately, then run node prisma/test-student-staging-https.mjs --verify --confirm-staging. Clear secret test environment afterward. These tests are provided, not yet executed on a live staging service.
Review and test negative paths, expiry and concurrent refresh/verification, provider failure, abuse budgets, JWT and role revocation, HTTP forwarding spoof rejection, and no admin/debug access before approval.

## Assessment gate
Keep STUDENT_ASSESSMENTS_ENABLED=0 until reviewed private-bank import and syllabus/blueprint publication have succeeded, coverage is 100+ with exact subject quotas, and assessment/learning concurrency, expiry worker, session recovery and HTTP tests pass. Current known production coverage is 0. The flag is a staging capability gate only; it is not proof of review.
Current live branch is unchanged. No migration, email or database content has been applied by this commit. The existing v3.3 contract needs joint review of verification, transport, logout and subject breakdown DTOs. No public production release approval is claimed.
