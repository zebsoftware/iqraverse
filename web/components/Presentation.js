'use client';
import React from 'react';
const THEME_KEY = 'iqraverse-appearance-v1',
  THEME_EVENT = 'iqraverse-appearance';
function currentTheme() {
  return document.documentElement.dataset.iqTheme === 'dark' ? 'dark' : 'light';
}
function applyTheme(value) {
  document.documentElement.dataset.iqTheme = value === 'dark' ? 'dark' : 'light';
  window.dispatchEvent(new Event(THEME_EVENT));
}
function subscribe(notify) {
  window.addEventListener(THEME_EVENT, notify);
  return () => window.removeEventListener(THEME_EVENT, notify);
}
// Synchronize the document theme with the saved browser preference.
export function ThemeBoot() {
  React.useEffect(() => {
    try {
      applyTheme(localStorage.getItem(THEME_KEY));
    } catch {
      applyTheme('light');
    }
    const sync = (e) => {
      if (e.key === THEME_KEY || e.key === null) applyTheme(e.newValue);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return null;
}
const icons = {
  book: (
    <>
      <path d="M12 6c-3-3-7-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2Zm0 0v15" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5" />
    </>
  ),
  quiz: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h4" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V12m8 8V4m8 16V8" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
      <path d="m12 12 8-8" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V6a4 4 0 0 1 8 0v4" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H4v16h6m5-13 5 5-5 5m-7-5h12" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" />
    </>
  ),
  moon: <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  roadmap: (
    <>
      <path d="M4 20V4h16M8 15l4-4 3 3 5-6" />
    </>
  ),
  cap: (
    <>
      <path d="m2 8 10-5 10 5-10 5-10-5Zm4 3v6c4 3 8 3 12 0v-6m4-3v7" />
    </>
  ),
};
export function Glyph({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name] || icons.book}
    </svg>
  );
}
// Theme selection uses the shared preference store, not a server account update.
export function Appearance({ compact = false }) {
  const theme = React.useSyncExternalStore(subscribe, currentTheme, () => 'light');
  function select(value) {
    applyTheme(value);
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {
      /* Browser storage unavailable. */
    }
  }
  return (
    <section className={compact ? 'appearanceCard menuAppearance' : 'panel appearanceCard'}>
      <h3>Appearance</h3>
      <p>Choose your preferred website theme.</p>
      <div className="appearanceChoices" role="group" aria-label="Color theme">
        {['light', 'dark'].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={theme === t}
            onClick={() => select(t)}
            className="appearanceChoice"
          >
            <span className={'themeMini ' + t}>
              <i />
              <b />
              <span />
              <span />
            </span>
            <span className="themeChoiceLabel">
              <Glyph name={t === 'light' ? 'sun' : 'moon'} size={16} />
              {t === 'light' ? 'Light' : 'Dark'} mode
            </span>
            <span className="themeIndicator" aria-hidden="true">
              {theme === t ? '✓' : ''}
            </span>
          </button>
        ))}
      </div>
      <small>Saved automatically in this browser.</small>
    </section>
  );
}
export function BookMark() {
  return (
    <svg viewBox="0 0 52 40" width="45" height="35" fill="none" aria-hidden="true">
      <path
        d="M5 25c7-1 15 1 21 7 6-6 14-8 21-7M7 20c6-1 13 1 19 7 6-6 13-8 19-7V12c-8 0-14 3-19 10-5-7-11-10-19-10v8M3 30c8-2 17 0 23 6 6-6 15-8 23-6"
        stroke="var(--green)"
        strokeWidth="2.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M15 3c5 2 8 6 11 12C29 9 32 5 37 3"
        stroke="var(--iq-coral)"
        strokeWidth="2.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
const navItems = [
  ['Overview', '/student'],
  ['Syllabus', '/student/exams'],
  ['Learning Hub', '/student/learn'],
  ['Build my quiz', '/student/practice'],
  ['Mock exams', '/student/mocks'],
];
function useDismiss(ref) {
  React.useEffect(() => {
    const close = (e) => {
      if (ref.current?.open && !ref.current.contains(e.target)) ref.current.open = false;
    };
    const key = (e) => {
      if (e.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
    };
  }, [ref]);
}
// Shared responsive student navigation; respect exam selection and mock lock.
export function StudentNav({ route, go, busy, locked, code }) {
  const ref = React.useRef(null);
  useDismiss(ref);
  if (!code || route === '/student/select' || route === '/assessment' || locked) return null;
  const items = [
    ...navItems,
    ['Results & history', '/student/results'],
    ['Topic performance', '/student/progress'],
    ['Courses', '/student/courses'],
  ];
  return (
    <>
      <nav className="studentTopNav premiumDesktopNav" aria-label="Learning navigation">
        {navItems.map(([name, path]) => (
          <button
            type="button"
            key={path}
            aria-current={route === path ? 'page' : undefined}
            disabled={busy}
            onClick={() => go(path)}
          >
            {name}
          </button>
        ))}
        <details className="navDropdown" key={route}>
          <summary
            className={['/student/results', '/student/progress'].includes(route) ? 'current' : ''}
          >
            Performance <Glyph name="chevron" size={14} />
          </summary>
          <div className="navMenu">
            {items.slice(5, 7).map(([name, path]) => (
              <button
                key={path}
                disabled={busy}
                onClick={(e) => {
                  e.currentTarget.closest('details').open = false;
                  go(path);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </details>
        <button
          type="button"
          aria-current={route === '/student/courses' ? 'page' : undefined}
          disabled={busy}
          onClick={() => go('/student/courses')}
        >
          Courses
        </button>
      </nav>
      <details className="navDropdown premiumMobileNav" ref={ref}>
        <summary aria-label="Open learning navigation">
          <Glyph name="menu" size={23} />
          <span>Menu</span>
        </summary>
        <div className="navMenu">
          {items.map(([name, path]) => (
            <button
              type="button"
              key={path}
              aria-current={route === path ? 'page' : undefined}
              disabled={busy}
              onClick={() => {
                ref.current.open = false;
                go(path);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </details>
    </>
  );
}
// Shared account menu with profile navigation and sign-out actions.
export function ProfileMenu({ user, go, signOut, busy, locked }) {
  const ref = React.useRef(null);
  useDismiss(ref);
  const initials =
    String(user.displayName || 'Student')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase())
      .join('') || 'S';
  const nav = (path) => {
    ref.current.open = false;
    go(path);
  };
  return (
    <details className="navDropdown accountDropdown" ref={ref}>
      <summary aria-label="Account menu">
        <span className="newAvatar">{initials}</span>
        <Glyph name="chevron" size={15} />
      </summary>
      <div className="navMenu premiumAccountMenu">
        <div className="accountMenuIdentity">
          <span className="newAvatar large">{initials}</span>
          <div>
            <strong>{user.displayName}</strong>
            <small>{user.email}</small>
            <span className="tag">Student</span>
          </div>
        </div>
        <div className="accountMenuLinks">
          <button disabled={busy || locked} onClick={() => nav('/student/profile')}>
            <Glyph name="user" /> My profile
          </button>
          <button disabled={busy || locked} onClick={() => nav('/student/profile')}>
            <Glyph name="lock" /> Change password
          </button>
          <button disabled={busy || locked} onClick={() => nav('/roadmap')}>
            <Glyph name="roadmap" /> Product roadmap
          </button>
          <button
            disabled={busy || locked}
            onClick={() => {
              ref.current.open = false;
              signOut();
            }}
          >
            <Glyph name="logout" /> Sign out
          </button>
        </div>
        <Appearance compact />
      </div>
    </details>
  );
}
function Stat({ label, value, detail, icon, onClick, coverage = null }) {
  return (
    <button className="panel premiumStat" type="button" onClick={onClick}>
      <span className={'premiumGlyph ' + (icon === 'book' ? 'coral' : '')}>
        <Glyph name={icon} size={25} />
      </span>
      <span className="premiumStatText">
        <b>{label}</b>
        <strong>{value}</strong>
        <small>{detail}</small>
        {coverage !== null && (
          <span className="overviewCoverageTrack" aria-hidden="true">
            <span style={{ width: `${coverage}%` }} />
          </span>
        )}
      </span>
    </button>
  );
}
// Student overview uses published syllabus and loaded assessment data.
export function StudyWelcome({
  user,
  code,
  name,
  variant,
  subjects,
  go,
  history = [],
  historyLoaded = false,
  historyError = '',
  historyMode = 'practice',
  progress,
}) {
  const active = Boolean(variant),
    topics = active ? subjects.reduce((n, s) => n + s.topics.length, 0) : null,
    assessed =
      active && Array.isArray(progress?.topics)
        ? new Set(progress.topics.filter((t) => t.distinctAnswered > 0 || t.provisional?.distinctAnswered > 0).map((t) => t.topicId)).size
        : null,
    coverage =
      topics > 0 && assessed !== null ? Math.min(100, Math.round((100 * assessed) / topics)) : null;
  const activity =
    historyLoaded && !historyError
      ? [...history]
          .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
          .slice(0, 3)
      : [];
  return (
    <>
      <div className="premiumGreeting">
        <span className="eyebrow">Student dashboard</span>
        <h1>
          Welcome back, <em>{user.displayName || 'Student'}.</em>
        </h1>
        <p>Continue your {code} preparation and track your progress.</p>
      </div>
      <section className="studyWelcome premiumHero">
        <div className="studyWelcomeCopy">
          <span className="premiumHeroTag">
            <Glyph name="cap" size={18} /> Your selected examination
          </span>
          <h2>
            {name || code} <span>({code})</span>
          </h2>
          <p>
            {active
              ? 'Study your syllabus, practice important topics and build exam confidence.'
              : 'Your selected pathway is awaiting published study content.'}
          </p>
          <div className="actions">
            <button className="button" type="button" onClick={() => go('/student/learn')}>
              <Glyph name="book" size={18} /> Continue learning
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => go('/student/practice')}
            >
              <Glyph name="target" size={18} /> Start practice
            </button>
          </div>
        </div>
        <div className="premiumHeroArt" aria-hidden="true" />
      </section>
      <div className="welcomeStats premiumStats overviewStats">
        <Stat
          label="Subjects"
          value={active ? subjects.length : '—'}
          detail="Explore your syllabus"
          icon="layers"
          onClick={() => go('/student/exams')}
        />

        <Stat
          label="Study topics"
          value={topics ?? '—'}
          detail="Explore learning materials"
          icon="book"
          onClick={() => go('/student/learn')}
        />

        <Stat
          label="Mock exams"
          value="Exam mode"
          detail="Simulate real exam conditions"
          icon="clock"
          onClick={() => go('/student/mocks')}
        />

        <Stat
          label="Topic coverage"
          value={coverage === null ? '—' : coverage + '%'}
          detail={
            coverage === null
              ? 'Assessment data unavailable'
              : `${assessed} of ${topics} topics attempted (${progress.mode})`
          }
          coverage={coverage}
          icon="chart"
          onClick={() => go('/student/progress')}
        />
      </div>

      {active && topics > 0 && (
        <section className="overviewRecommendation">
          <span className="premiumGlyph">
            <Glyph name="target" size={28} />
          </span>

          <div className="overviewRecommendationText">
            <span className="eyebrow">Recommended next step</span>
            <h3>
              {coverage === null
                ? 'Start your preparation'
                : assessed < topics
                  ? 'Explore unattempted topics'
                  : 'Review your performance'}
            </h3>
            <p>
              {coverage === null
                ? 'Complete a practice quiz to start tracking your performance.'
                : assessed < topics
                  ? `You have attempted ${assessed} of ${topics} syllabus topics in ${progress.mode} mode. Continue practising to identify areas for improvement.`
                  : 'Review your results and revisit topics that need more practice.'}
            </p>
          </div>

          <button
            type="button"
            className="overviewRecommendButton"
            onClick={() =>
              go(
                coverage === null
                  ? '/student/practice'
                  : assessed < topics
                    ? '/student/exams'
                    : '/student/progress'
              )
            }
          >
            {coverage === null
              ? 'Start practice'
              : assessed < topics
                ? 'Explore syllabus'
                : 'View performance'}
            <Glyph name="arrow" size={18} />
          </button>
        </section>
      )}

      <div className="premiumDashboardLower overviewLower">
        <section className="panel premiumQuick">
          <h3>Quick actions</h3>
          <div className="premiumQuickGrid">
            {[
              ['Explore syllabus', 'Subjects and weightage', '/student/exams', 'layers'],
              ['Learning Hub', 'Study and revise', '/student/learn', 'book'],
              ['Build a quiz', 'Custom practice', '/student/practice', 'target'],
              [
                'Take a mock exam',
                'Test yourself under timed conditions',
                '/student/mocks',
                'quiz',
              ],
            ].map(([title, detail, path, icon], i) => (
              <button key={path} type="button" onClick={() => go(path)}>
                <span className={'premiumGlyph ' + (i % 2 ? 'coral' : '')}>
                  <Glyph name={icon} size={23} />
                </span>
                <span className="overviewActionText">
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </span>
                <Glyph name="arrow" size={18} />
              </button>
            ))}
          </div>
        </section>

        <section className="panel premiumRecent">
          <div className="between">
            <h3>Recent results</h3>
            <button className="plainLink" onClick={() => go('/student/results')}>
              View all →
            </button>
          </div>

          {historyError ? (
            <p>Results are temporarily unavailable.</p>
          ) : !historyLoaded ? (
            <p>Loading saved results…</p>
          ) : !activity.length ? (
            <p>No completed {historyMode} attempts yet.</p>
          ) : (
            activity.map((a) => (
              <div key={a.attemptId} className="premiumActivity">
                <span className="premiumGlyph">
                  <Glyph name="quiz" size={19} />
                </span>
                <div>
                  <strong>{a.mode === 'mock' ? 'Mock examination' : 'Practice quiz'}</strong>
                  <small>{new Date(a.submittedAt).toLocaleString()}</small>
                </div>
                <b>
                  {Number.isFinite(a.earnedMarks) && Number.isFinite(a.availableMarks)
                    ? `${a.earnedMarks}/${a.availableMarks}`
                    : '—'}
                </b>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}
