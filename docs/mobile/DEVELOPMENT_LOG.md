# IqraVerse mobile development log

## Milestone 01 — Application shell (2026-11-28)

Branch: feature/mobile-foundation. Baseline: team blueprint and API contract v3.3.

- 0078dae: restore missing AppColors constants using dart:ui.
- 1e78ae1: branded welcome screen with explicitly labeled preview entry.
- 602e9f3: four examination identities.
- 91736a9: Riverpod active exam state.
- b2accf4: initial examination selection.
- 9b001b4: dashboard and five-tab navigation.
- d5d92a3: GoRouter routes and missing-exam guard.
- 744e867: MaterialApp.router with centralized themes.
- deb59f4: replace generated counter entry point.
- da66f95: widget test for exam selection and switching.

## Architecture

main.dart -> ProviderScope -> IqraVerseApp -> GoRouter -> feature screens.
Exam selection uses a nullable Riverpod Notifier; state is in memory only.
Feature-first directories separate presentation, application and domain.
The five tabs are Home, Courses, Practice, Mock Tests and Profile.
Profile exposes exam switching. Home shows the current exam.

## Verification status

GitHub writes succeeded. Flutter analysis, formatting, widget tests and APK build
have not yet been executed for this milestone. The earlier template APK build
does not verify this new code.

## Limitations

This is a development preview, not an authenticated application. Courses,
practice and mock tests are placeholders; no real student data is fabricated.
Theme defaults to dark; user preferences and persistent exam selection are
pending. Backend integration must follow API contract v3.3; secure examination
timing and scoring must remain server-authoritative. No main branch merge.

## Next steps

1. Verify analysis and tests, correct failures.
2. Configure Android CI and debug APK artifacts.
3. Implement student authentication and session handling.
4. Integrate NSCT curriculum and practice before expanding mock functionality.

## Milestone 02 — CI and authentication preview (2026-11-28)

- fa0bf8d: Android GitHub Actions workflow with Flutter 3.50.1, Temurin 25,
  lockfile enforcement, advisory formatting, mandatory analysis/test/build,
  and 14-day debug APK artifact retention.
- 3872d63: field validation aligned with Register and Login DTOs in v3.3.
- 7685132: responsive login/registration preview with obscured password.
- d6493ad: unit tests for field validation.
- e55796c: welcome screen entry points.
- 99daf13: login and registration routes.

The forms never submit credentials or create a session. The contract requires
joint approval of native token transport before real auth integration.
Recovery and verification endpoints also require reviewed contracts.
Preview access remains explicitly labeled; do not ship it as authentication.
No credentials or secrets have been added.

GitHub Actions runs were observed in progress, with older runs cancelled by
concurrency. No successful analysis, test, or APK result has been confirmed.
Formatting is advisory until the baseline is stabilized. Action references use
version tags and should be pinned to reviewed commit SHAs before release.
Next: inspect CI results and fix failures; agree native session transport with
backend developer; integrate one NSCT catalog/practice slice.

## Milestone 03 — NSCT curriculum preview and networking (2026-11-28)

- a9a7103: ten competency names and proposed mock quotas from blueprint v3.3 section 3A.
- e56fd9b: competency list and detail view, explicitly unpublished preview.
- e41caaf: unit test for ten unique areas and total quota of 100.
- 8300e64: NSCT-only curriculum access within Courses.
- 4832c3e: configurable Dio client with timeouts and API path validation.
- 71b2afb: v3.3 catalog endpoints with optional syllabus edition and cancellation.

Previous milestone CI run 46139897344 succeeded for revision 99daf13.
Artifact 15261042840 contains the Android debug APK.
New milestone build is not verified yet. Catalog data is local, not live;
topic mapping, independent resources and course enrollment are not implemented.
No official duration/count or question-bank publication claims.
The client and repository are not wired to UI or authentication; real base
URL, typed DTOs, session transport and backend integration remain pending.
Only mobile branch and mobile documentation changed.

## Milestone 04 — CI regression fix and NSCT practice (2026-11-28)

CI run 46140620722 failed in flutter analyze due to use_null_aware_elements
in catalog_repository.dart line 26. Tests and APK build were skipped.
- 94b34f1: replace conditional map entry with Dart null-aware value syntax.
- 7066816: immutable practice question model and score calculation.
- 92e0aa1: ten original sample questions, one per NSCT competency, and filtering.
- dd2b1bd: untimed practice configuration, single-answer session, explanations and results.
- bdea1b6: connect practice to NSCT navigation.
- b311647: unit tests for question integrity, filtering and scoring.

Practice is local preview only, with deterministic selection and no persistence,
official question bank, live API or server results. Secure mock functionality is
not implemented and must not reuse this client-side answer-key design.
Latest CI result must be checked before marking this milestone verified.

## Milestone 05 — Secure mock foundation (2026-11-28)

Previous CI run 46140947824 succeeded for b311647; artifact 15262005027
contains the debug APK with NSCT practice and the catalog analyzer fix.

- 07889ce: mock API repository for start, resume, answer saving, integrity
  events, submit and result. Caller must supply authenticated session-bound Dio.
- 7ceb780: countdown estimate from server deadline and monotonic elapsed time.
- 009c68a: pure screen-away excursion tracker, grace and coalescing.
- fedc828: tests for countdown and excursion logic.
- b22cfef: four-exam rules screen; start remains disabled until a published
  blueprint, policy, authenticated session and approved bank are available.
- 8d539cf: expose mock rules within student navigation.

No real mock session, question UI, lifecycle observer wiring, UUID generation,
durable event retry queue, screenshot protection or server integration yet.
No answer keys or scores are computed for mocks on mobile. The proposed
secure-v1 policy is not evidence of official proctoring. A disconnect alone is
not a violation. Server remains authoritative. New CI verification pending.

## Milestone 06 — Expanded frontend
Four exam local practice workspaces, in-memory practice analytics, courses
discovery, theme controls, timed rehearsal, recovery preview. CI run
46143165641 succeeded for 48560a4; artifact 15263185203.

## Milestone 07 — Backend synchronization (2026-11-29)
Reviewed backend revision 4393d0bd19220aedd4a65cbb25e57fea373342f6.
- 5f8802b: opt-in native development session, secure refresh storage.
- bd01597: NSCT server practice and analytics repository.
- c88678f: local authentication and published exam list.
- f2d4f4d: published topic filters, answer saving, submit and server results.
- a87652f: debug-only welcome entry.
- 6db2d47 / 710c10e: debug-only loopback network configuration.

Backend local auth requires NODE_ENV not production, AUTH_LOCAL_HTTP=1,
AUTH_LOCAL_NATIVE=1, loopback remote address and verified test student.
On the backend host use port 3001; with USB Android connected, run
adb reverse tcp:3001 tcp:3001
flutter run --dart-define=IQRA_LOCAL_BACKEND=true
from mobile/. No public HTTP exposure or release bypass. Sign out before
leaving the local workspace; persistent session restore is not implemented.
New app integration is not end-to-end verified. Standard CI APK excludes
the opt-in workspace. Backend analytics-persistence imports fail, uuid,
withOwner and resultDto from practice-persistence, which at inspected
revision do not export them; backend owner must verify/fix startup.
Public verification/recovery, secure mock, courses, production transport,
durable attempt recovery, typed DTOs and pagination UI remain pending.
No changes to backend or main. Azmat's separate chat was not accessible;
the audit used committed source.

## Refined mobile prototype alignment (2026-11-29)

User explicitly supplied the refined mobile prototype v3.3 as the UI reference.
Primary destinations now Home, Study, Practice, Mock Tests, Profile.
This supersedes the previous Courses-tab decision for mobile UI; coordinate
the terminology with the team blueprint owner. Courses remain within Study.
- 84ca785: branded home, compact active exam, study hero, quick actions, actual local progress.
- b409fbc: searchable exam-specific subjects, study guides, separate instructor course Explore/My learning.
- 0a95272: Profile > My Examination.
- 4125e84: navigation regression test exercises Study and examination switch.
Previous build 46276453579 succeeded at 7597c27. New revision verification pending.
The pasted prototype specifies hierarchy, not pixel-perfect measurements;
original editable visual prototype unavailable. Published chapters/topics,
instructor course content, account connection and full secure mock remain
pending. No fake student records or courses introduced.

## Prototype alignment — 2026-11-29
User clarified that Courses remains a dedicated primary tab with only Available courses and My courses. Home retains IqraVerse wordmark, compact exam label, study entry, practice/mock shortcuts and actual local progress. Independent Study is accessed through Home and does not require enrollment. Profile > My Examination retains exam switching. Preserve coral/dark branding and five destinations Home, Courses, Practice, Mock Tests, Profile.
- 3415eae: standalone searchable Study screen.
- a2e2202: two course lists with honest empty states pending published content and enrollment service.
- 5f0794c: Home study route and Courses navigation.
- d250554: regression test covering Study, both course sections and exam switching.
CI run 46282624871 started; success and new APK not yet verified. Exact original prototype artwork unavailable; no claim of pixel-perfect reproduction. No backend changes.
