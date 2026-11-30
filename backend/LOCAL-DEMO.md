# Tomorrow's local NSCT demonstration (not production)
Use this branch only on a developer machine. Railway stays on feature/backend-foundation and health-only.
One NestJS application, one disposable local PostgreSQL database; not another deployed backend.

## Windows setup
Close any previous server on port 3001. Start Docker Desktop. Clone into a fresh directory:
```powershell
git clone --branch demo/nsct-local --single-branch https://github.com/zebsoftware/iqraverse.git iqraverse-nsct-demo
cd iqraverse-nsct-demo/backend
powershell -NoProfile -ExecutionPolicy Bypass -File ./setup-local-demo.ps1
npm.cmd start
```
Setup creates a separate PostgreSQL 17 container bound to 127.0.0.1:55432. Does not reset/delete your normal database. Generates .env with private random credentials, validates Prisma, applies all eight candidate migrations, seeds roles and NSCT, creates the labeled demo bank and 10 example study snippets, runs isolated tests. Stops on error. Do not blindly rerun after failure; preserve logs and inspect. Existing container or .env is refused.
Second terminal in same backend directory:
```powershell
node prisma/test-local-demo-http.mjs
```
Only if PASS is printed and process exits successfully may you claim these local flows passed. Migration/HTTP tests have not been run by the code author against PostgreSQL.
Base URL http://127.0.0.1:3001/api/v1. Swagger http://127.0.0.1:3001/docs.
Student email student@example.invalid, generated password in ignored backend/.env (IQRAVERSE_DEMO_PASSWORD). Never commit or share publicly.
Web: use existing Next.js same-origin proxy to local backend; origin must be http://localhost:3000, no broad CORS.
Android: on same computer via USB debugging/emulator with adb reverse tcp:3001 tcp:3001, use http://127.0.0.1:3001/api/v1; local-only debug network config. Do not expose backend on LAN or tunnel it.

## Content
100 existing public original development fixture MCQs have the exact ten quotas; ten small demonstration notes use the first question per subject. Synthetic fixture moderation state is clearly labeled and does not constitute genuine human review. Never deploy or transfer this database. Production-ready private bank remains 0 until reviewed release.
The user's actual 50 lessons were not supplied in this branch. Use manage-learning.mjs --check with the private lesson manifest as documented in LEARNING-REVIEW.md; authorize rights and stage in a separate reviewed content workflow. Do not present the 10 sample notes as the user's 50 lessons.
Blueprint label and lesson titles clearly state DEMO, not official NSCT evidence. After a mock, answers appear in results. During active mock, lesson reads return 409 ACTIVE_SECURE_MOCK.
Production authentication, migrations, private question bank, curriculum release and frontend contract changes still require independent review and real tests. Never merge demo seed or demo startup restriction into production.
