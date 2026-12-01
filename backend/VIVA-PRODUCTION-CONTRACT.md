# IqraVerse production release contract
Branch release/viva-production; existing service https://iqraverse-production-c4667bc0.up.railway.app/api/v1. No parallel deployment required. Public student enrollment is supported through an explicit configuration mode; the previous team-only setting remains available for controlled testing. CI must pass on the exact candidate SHA; team must verify real ingress, backup/restore and sender delivery before activation. No database reset.

## Railway settings
Use the existing backend and its existing PostgreSQL reference. Root /backend. Build: npm ci --include=dev && npx prisma generate. Pre-deploy: npx prisma migrate deploy. Start: npm start. Health: /api/v1/health.
Keep current deployment health-only until preflight and publication. Back up PostgreSQL, verify restore and migration status. Before migration 7, check SELECT COUNT(*) FROM assessments WHERE mode='mock'; expect 0, otherwise stop for legacy data migration review. Rehearse upgrade from existing six migrations; never run migrate reset or db push in production.
Set NODE_ENV=production, DATABASE_URL=${{Postgres.DATABASE_URL}}, PORT=Railway managed, AUTH_LOCAL_HTTP=0, AUTH_LOCAL_NATIVE=0, AUTH_PUBLIC_HOST=iqraverse-production-c4667bc0.up.railway.app.
Existing JWT_ACCESS_SECRET must be 64 lowercase hex; generate independent AUTH_RATE_SECRET and AUTH_OTP_SECRET as 64 lowercase hex, never share. Set RESEND_API_KEY, AUTH_EMAIL_FROM (verified sender), STUDENT_API_STAGE=native-viva-v1 (existing compatibility name; not a team restriction).
Public mode: STUDENT_REGISTRATION_MODE=public, AUTH_EMAIL_DOMAIN_VERIFIED=1 (only after the sender domain is actually verified in Resend). VIVA_STUDENT_EMAILS is not required and any old value is ignored. Remove RESEND_TEST_RECIPIENT. Public mode refuses the resend.dev testing domain (including subdomains) and refuses startup without the explicit domain-verification attestation. The flag is not a live provider check. Set AUTH_EMAIL_FROM to a sending address on the team's verified domain, and confirm real email delivery to independent inboxes.
Restricted mode: STUDENT_REGISTRATION_MODE=team-only (also the default for production when omitted), VIVA_STUDENT_EMAILS (comma-separated actual student-team emails, at most 20). With onboarding@resend.dev set RESEND_TEST_RECIPIENT to the actual Resend account owner's allowlisted email. No manual verification bypass. Existing review-stage defaults remain unchanged.
Initial flags RAILWAY_HEALTH_ONLY=1, AUTH_INGRESS_REVIEWED=0, STUDENT_CATALOG_ENABLED=0, STUDENT_LEARNING_ENABLED=0, STUDENT_PRACTICE_ENABLED=0, STUDENT_ASSESSMENTS_ENABLED=0.
Once exact release SHA passes CI, actual existing production ingress is documented (HTTPS termination/redirect, forwarding header overwrite, no untrusted private network services/public DB TCP proxy), change AUTH_INGRESS_REVIEWED=1 and RAILWAY_HEALTH_ONLY=0. Never claim ingress verification based solely on CI headers. Keep unrelated flags disabled until content gates pass. For reviewed web proxy enable dual-viva-v1 plus AUTH_WEB_ORIGIN (canonical HTTPS website origin) and AUTH_WEB_PROXY_SECRET (independent 64 lowercase hex, server-only on both services). No CORS bypass or embedded proxy secret in frontend.
Existing production roles/curriculum are seeded; do not rerun draft seed once published. Use verified active admin and actual review record: NSCT_RELEASE_OPERATOR_EMAIL and NSCT_SYLLABUS_APPROVAL_REFERENCE. While restricted, node prisma/publish-nsct-catalog.mjs --check then --apply --confirm-reviewed-syllabus. This publishes syllabus alone without question-bank readiness. Set STUDENT_CATALOG_ENABLED=1 after success. Lesson import/review via LEARNING-REVIEW.md; practice only when approved private question supply and integration test pass. Full mocks only after reviewed bank covers all quotas, approved blueprint evidence, secure mock tests and recovery policy. No real private manifest is present in repo. Run node prisma/check-production-readiness.mjs. Never use CI or public dev fixtures as production content.
Rollback public enrollment: return to STUDENT_REGISTRATION_MODE=team-only with an explicit valid VIVA_STUDENT_EMAILS list (non-listed students will lose session access until public mode resumes), or set RAILWAY_HEALTH_ONLY=1 for full shutdown; disable individual affected flags as appropriate, keep applied additive migrations and existing data; do not destructive-reset. No deployment or content publication performed by this file.

## Client API
Base /api/v1. Native: X-IqraVerse-Client: native on ALL non-health requests, Content-Type: application/json on JSON mutations. No Origin/Cookie/Sec-Fetch-* headers; never spoof forwarding headers. Bearer access for protected calls; store refresh token in platform secure storage, access in memory, serialize refresh. Web: same-origin server proxy, server-only proof X-IqraVerse-Web-Proxy, exact Origin and X-IqraVerse-CSRF:1 on mutations; cookie only refresh/logout; web refresh never JSON. No admin routes or public Swagger.
| Method | Path | Body / response |
|---|---|---|
| GET | /health | 200 {status:"ok"} |
| POST | /auth/register | {email,password,displayName} -> 201 User; 503 if email unavailable; may have created account before provider failure, use resend |
| POST | /auth/verify-email | {email,code:"012345"} -> 200 Message; six digit STRING, 10 minutes, 5 failed attempts, resend after 60s |
| POST | /auth/resend-verification | {email} -> 200 generic Message |
| POST | /auth/login | {email,password} -> 200 Session |
| POST | /auth/refresh | native {refreshToken}; web {} and cookie -> 200 Session |
| POST | /auth/logout | bearer plus native {refreshToken} or web {} and cookie -> 200 Message |
| POST | /auth/forgot-password | {email} -> generic 200 Message |
| POST | /auth/reset-password | {token,password} -> 200 Message; 64 hex token, 30 minutes, new password min 12; revokes all sessions |
| GET | /me | bearer -> User |
| PATCH | /me | bearer {displayName} -> User; no email or role changes |
| GET | /capabilities | bearer -> {catalog,learning,practice,mock,registration:"public"|"team-only"|"review"} |
| GET | /exams/variants | published active variants array |
| GET | /exams/variants/{variantId}/subjects | subject array, each contains topics with chapterId/chapterName; optional syllabusVersionId query |
| GET | /exams/variants/{variantId}/blueprints | published mock blueprint array; optional syllabusVersionId |
| GET | /learning/topics/{topicId}/lessons | [{id,topicId,code,version,sortOrder,title,summary}] |
| GET | /learning/lessons/{lessonId} | lesson summary fields plus bodyText,sourceTitle; render safe text |
| POST | /attempts/custom | Idempotency-Key required, {variantId,topicIds,difficulty,count,formats?:["single_select"]} -> 201 Attempt |
| POST | /attempts/mock | Idempotency-Key required, {blueprintId} -> 201 Attempt |
| GET | /attempts/mock/recovery | bearer; {attempt: metadata or null}, no questions/keys |
| POST | /attempts/{attemptId}/recover | bearer {action:"finalize_saved_answers",password} -> 200 {recovery:"finalized",result}; explicit irreversible submission, not resume |
| GET | /attempts/{attemptId} | Attempt with server time, deadline, safe items and saved answers |
| PUT | /attempts/{attemptId}/answers/{itemId} | {answer:optionId} -> 200 Message |
| POST | /attempts/{attemptId}/submit | 200 Result |
| GET | /attempts/{attemptId}/result | finalized Result only |
| POST | /attempts/{attemptId}/integrity-events | {eventId:uuid,type:"screen_away"} -> event state; deduplicate same UUID |
| GET | /attempts?variantId={uuid} | history {items,nextCursor}; optional mode,syllabusVersionId,cursor,limit |
| GET | /progress/{variantId} | {variantId,syllabusVersionId,mode,topics}; optional mode and syllabusVersionId |

User={id,email,displayName,roles}; Message={message}; native Session={accessToken,refreshToken,expiresIn,user}; web Session excludes refreshToken and uses HttpOnly Secure SameSite Strict cookie. Access 900s, refresh family up to 7d. Registration password min 8, reset password min 12. Only exclusively student-role accounts; unverified users cannot login. In public mode any valid email may register, verify, login and recover its password. The allowlist applies only in team-only mode. Registration, OTP, verification resend, login, refresh and recovery budgets remain enforced; no admin route is exposed. After reset clear stored credentials and re-login.
Attempt fields id,mode,status,variantId,syllabusVersionId,blueprintId,startedAt,deadlineAt,items,savedAnswers,serverTime,integrity,completionReason. Item={id,topicId,format,prompt,options:[{id,label}],marks}. Result includes attemptId,variantId,syllabusVersionId,blueprintId,mode,submittedAt,integrity,completionReason,earnedMarks,availableMarks,objectiveAnswered,objectiveCorrect,pendingReview,review, plus mock subjectBreakdown [{subjectId,subjectName,totalQuestions,correct,incorrect,unanswered,availableMarks,earnedMarks,accuracy}] with accuracy percent or null. No correct answers/explanations before finalization. Proposed full mock 100 questions / 120 min; not official exam timing without evidence. Server deadline authoritative; three distinct accepted screen-away events finalize; no cheating claim.
400 VALIDATION_ERROR / INVALID_TOKEN, 401 UNAUTHENTICATED / EMAIL_NOT_VERIFIED / INVALID_SESSION, 403 FORBIDDEN, 404 NOT_FOUND, 409 ACTIVE_SECURE_MOCK / INSUFFICIENT_QUESTION_BANK / IDEMPOTENCY_CONFLICT / ATTEMPT_ACTIVE / ATTEMPT_FINALIZED, 429 RATE_LIMITED, 503 SERVICE_UNAVAILABLE. Handle unavailable gates with visible UI state, not dummy data. No automatic mock session transfer. Audited lost-session recovery uses fresh password proof on a different session, submits saved answers (user_submit before deadline, deadline expiry otherwise), revokes the original family for active attempts, and grants that recovery family finalized result access. The original binding, saved answers, timer and violation history are preserved. No active mock takeover. This extends master v3.3 for OTP, profile and capabilities; team must confirm exact client integration.

For consolidated content publication and one activation report, use [PRODUCTION-ACTIVATION.md](./PRODUCTION-ACTIVATION.md). This supersedes separate publication commands when using the consolidated operator tool.
