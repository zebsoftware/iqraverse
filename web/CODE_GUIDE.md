# IqraVerse web code guide

This guide maps the web source as of the student redesign checkpoint `a84d5ac`.
It is intended for team maintenance and FYP demonstration. Paths are relative to `web/`.

## Page and component map

| Feature | Main source |
| --- | --- |
| Application routes, navigation and data loading | `components/Workspace.js` |
| Public account screens and student profile | `components/AccountExperience.js` |
| Shared navigation, brand, overview and appearance | `components/Presentation.js` |
| Exam selection and quiz configuration | `components/Workspace.js` (`examChoice`, `practice`) |
| Syllabus search | `components/SyllabusExplorer.js`, `lib/syllabus-view.js` |
| Learning Hub | `components/LearningHub.js`, `lib/learning.js` |
| Untimed practice session and review | `components/PracticeSession.js` |
| Mock catalogue and secure mock lifecycle | `components/SecureMock.js`, `lib/mock.js` |
| Active mock layout | `components/MockSession.js` |
| Previous-exam recovery | `components/MockRecovery.js` |
| Assessment report | `components/Performance.js` |
| Results and History | `components/HistoryStudio.js` |
| Topic Performance | `components/TopicStudio.js`, `lib/performance.js` |
| Courses placeholder | `components/CoursesComingSoon.js` |
| All shared and page-scoped styling | `app/globals.css` |

## How to change the design

1. Identify the route in `Workspace.js` and the component in the table above.
2. Find the relevant JSX `className`, then search for that selector in `app/globals.css`.
3. Read the stylesheet section comments. Later rules can override earlier rules through the CSS cascade.
4. Preserve shared navigation and theme variables. Check light and dark themes and narrow mobile viewports.
5. Do not remove earlier stylesheet rules just because a similar later rule exists: responsive and state selectors may still depend on them.

## Data and authentication flow

The browser uses `lib/api.js` for same-origin `/api/v1` requests. `Workspace.js` manages the authenticated session and routes. Production requests enter `app/api/v1/[...path]/route.js`, which delegates to the server-only `lib/student-proxy.mjs`. The proxy forwards supported requests to the configured Railway backend, which owns PostgreSQL access. The local demo uses the localhost rewrite in `next.config.mjs`. These are different environments; a successful local build does not prove production connectivity.

`lib/account-capabilities.js` validates authenticated feature capabilities and profile changes. `lib/account.js` maps recognized account roles and avatar initials. `lib/live.js` validates quiz scope and maps server-saved answers. `lib/practice-scope.js` derives chapter scope. `lib/performance.js` validates scoped assessment results and calculates display statistics from loaded records. Never expose server-only credentials in client code or commit `.env.local`.

## Assessment boundaries

- The backend selects questions, persists answers and owns final scoring and mock integrity decisions.
- `SecureMock.js` coordinates the browser lifecycle; `MockSession.js` renders the active examination. Keep these responsibilities separate.
- Browser fullscreen/focus checks and watermarks are deterrents, not guarantees against screenshots or recording.
- Topic assessment coverage is not mastery. Preserve server statuses including insufficient and unassessed.
- Missing, unpublished or unsupported data must remain unavailable rather than being fabricated.

## Verification before a release

Run from `web/`: `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
Review `git diff --stat` and the source diff before committing. Manually verify navigation, profile controls, syllabus/learning, practice, mock review and results with the intended environment. Confirm the deployed production API and authenticated data separately. Do not deploy until the release is approved.

The formatting pass intentionally preserves source-file structure and CSS rule order. It does not remove historical CSS or refactor business logic. Future stylesheet consolidation should be a separate tested change.

