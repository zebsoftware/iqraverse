'use client';
import CoursesComingSoon from './CoursesComingSoon.js';
import React from 'react';
import PracticeSession from './PracticeSession.js';
import LearningHub from './LearningHub.js';
import SyllabusExplorer from './SyllabusExplorer.js';
import { lessonSummaries, lessonDetail, learningError } from '../lib/learning.js';
import SecureMock from './SecureMock.js';
import {
  detectCapabilities,
  unavailableFeature,
  displayNameInput,
  validateUpdatedProfile,
} from '../lib/account-capabilities.js';
import { AccountAccess, StudentProfile } from './AccountExperience.js';
import {
  ThemeBoot,
  BookMark,
  StudentNav,
  ProfileMenu,
  StudyWelcome,
  Glyph,
} from './Presentation.js';
import { readMock } from '../lib/mock.js';
import { api } from '../lib/api.js';
import { exams, futureFeatures } from '../lib/catalog.js';
import { accountRole, buildQuiz, answersOf } from '../lib/live.js';
import { practiceSubjects, practiceChapters } from '../lib/practice-scope.js';
import { HistoryPanel, TopicPanel, AssessmentReport } from './Performance.js';
import { historyScope, scopedHistory, scopedProgress } from '../lib/performance.js';

const links = {
  student: [
    ['Overview', '/student'],
    ['Syllabus', '/student/exams'],
    ['Learning Hub', '/student/learn'],
    ['Build my quiz', '/student/practice'],
    ['Mock exams', '/student/mocks'],
    ['Results & history', '/student/results'],
    ['Topic performance', '/student/progress'],
    ['My courses', '/student/courses'],
    ['Profile', '/student/profile'],
    ['Product roadmap', '/roadmap'],
  ],
  instructor: [
    ['Overview', '/instructor'],
    ['Instructor verification', '/instructor/verification'],
    ['My courses', '/instructor/courses'],
    ['Create course', '/instructor/create'],
    ['Question authoring', '/instructor/questions'],
    ['Course progress', '/instructor/progress'],
  ],
  admin: [
    ['Overview', '/admin'],
    ['Users & roles', '/admin/users'],
    ['Instructor approvals', '/admin/approvals'],
    ['Content review', '/admin/reviews'],
    ['Syllabus & blueprints', '/admin/syllabus'],
    ['Question bank', '/admin/questions'],
    ['Sources & audit', '/admin/audit'],
  ],
};
const publicRoutes = ['/', '/login', '/register', '/verify', '/recovery', '/courses', '/roadmap'];
const Button = ({ children, secondary = false, ...p }) => (
  <button type="button" className={secondary ? 'button secondary' : 'button'} {...p}>
    {children}
  </button>
);
const Panel = ({ children, className = '' }) => (
  <section className={'panel ' + className}>{children}</section>
);
const Tag = ({ children }) => <span className="tag">{children}</span>;
const Note = ({ children }) => <p className="note">{children}</p>;
const Field = ({ label, children }) => (
  <label className="field">
    <span>{label}</span>
    {children}
  </label>
);
const Metric = ({ label, value, detail }) => (
  <Panel className="metric">
    <small>{label}</small>
    <strong>{value}</strong>
    <small>{detail}</small>
  </Panel>
);
const roleLabel = { student: 'Student', instructor: 'Teacher', admin: 'Admin' };
const authLock = (fn) =>
  navigator.locks?.request ? navigator.locks.request('iqraverse-web-auth', fn) : fn();
const message = (e) =>
  e?.status === 401
    ? 'Session expired or credentials rejected. Sign in again if needed.'
    : e?.message || 'Request failed.';
const initial = () => ({
  capabilities: null,
  capabilityState: 'unknown',
  route: '/',
  mockLocked: false,
  ready: false,
  user: null,
  role: null,
  code: null,
  variants: [],
  variant: null,
  subjects: [],
  subject: 'all',
  chapter: '',
  topic: 'all',
  difficulty: 'mixed',
  count: 3,
  attempt: null,
  index: 0,
  answers: {},
  result: null,
  resultItems: [],
  history: [],
  cursor: null,
  historyMode: 'practice',
  historyLoaded: false,
  historyError: '',
  progressMode: 'practice',
  progressError: '',
  progress: null,
  learningEntry: null,
  busy: false,
  notice: '',
  showPassword: false,
  loaded: false,
  adminSources: null,
  adminRecords: [],
  adminBatch: null,
  adminCursor: null,
});
// Application coordinator: route selection, session lifecycle, published data and student workflows.
export default class Workspace extends React.Component {
  state = initial();
  token = null;
  expires = 0;
  task = false;
  mounted = false;
  generation = 0;
  retryCreate = null;
  componentDidMount() {
    this.mounted = true;
    window.addEventListener('popstate', this.pop);
    this.restore();
  }
  componentWillUnmount() {
    this.mounted = false;
    this.generation++;
    window.removeEventListener('popstate', this.pop);
  }
  set = (patch) =>
    new Promise((resolve) => {
      if (!this.mounted) {
        resolve();
        return;
      }
      this.setState(patch, resolve);
    });
  // Route guards keep protected pages scoped to the account and prevent navigation during an active mock.
  resolve = (path, role = this.state.role, code = this.state.code) => {
    if (role === 'student' && this.state.mockLocked) return '/student/mocks';
    if (publicRoutes.includes(path))
      return role && ['/login', '/register', '/verify', '/recovery'].includes(path)
        ? role === 'student' && !code
          ? '/student/select'
          : '/' + role
        : path;
    if (path === '/assessment')
      return role === 'student' && code ? path : role ? '/' + role : '/login';
    if (!role) return '/login';
    if (path === '/student/select' && role === 'student') return path;
    if (!links[role]?.some((x) => x[1] === path)) return '/' + role;
    return role === 'student' && !code ? '/student/select' : path;
  };
  routeTo = async (path, replace = false) => {
    const route = this.resolve(path);
    if (replace) history.replaceState(null, '', route);
    else history.pushState(null, '', route);
    await this.set({
      route,
      notice: '',
      showPassword: false,
      ...(route !== '/student/learn' ? { learningEntry: null } : {}),
      ...(route !== this.state.route ? { result: null, resultItems: [] } : {}),
    });
    window.scrollTo(0, 0);
  };
  pop = () => {
    if (this.task) {
      history.replaceState(null, '', this.state.route);
      return;
    }
    this.go(location.pathname, true);
  };
  nav = (text, path, secondary = false) => (
    <Button disabled={this.state.busy} secondary={secondary} onClick={() => this.go(path)}>
      {text}
    </Button>
  );
  // Serialize user operations and surface backend failures without inventing local success.
  run = async (fn) => {
    if (this.task) return;
    this.task = true;
    await this.set({ busy: true, notice: '' });
    try {
      await fn();
    } catch (e) {
      await this.set({
        notice:
          e?.code === 'EMAIL_NOT_VERIFIED'
            ? 'Please verify your email first. Local test accounts require backend-owner verification.'
            : e?.code === 'INVALID_CREDENTIALS'
              ? 'Invalid email or password.'
              : message(e),
      });
    } finally {
      this.task = false;
      await this.set({ busy: false });
    }
  };
  // Accept server sessions only after validating the account role and token metadata.
  accept = async (session) => {
    const role = accountRole(session?.user);
    if (!role || typeof session.accessToken !== 'string' || !Number.isFinite(session.expiresIn))
      throw Error('Invalid server session.');
    this.token = session.accessToken;
    this.expires = Date.now() + session.expiresIn * 1000;
    await this.set({ user: session.user, role });
  };
  // Refresh the web session under the cross-tab auth lock and reject account identity changes.
  refresh = async () => {
    try {
      const s = await authLock(() => api.refresh());
      if (this.state.user && s.user?.id !== this.state.user.id)
        throw Error('Account changed in another tab. Sign in again.');
      await this.accept(s);
      return this.token;
    } catch (e) {
      this.token = null;
      this.expires = 0;
      await this.set({ ...initial(), ready: true, busy: true, route: '/login' });
      history.replaceState(null, '', '/login');
      throw e;
    }
  };
  access = async () => {
    if (!this.token || Date.now() >= this.expires - 30000) await this.refresh();
    return this.token;
  };
  call = async (fn, ...args) => fn(await this.access(), ...args);
  // Restore a session on page load before loading the selected student workspace.
  restore = async () => {
    const g = ++this.generation;
    this.task = true;
    let s = null,
      notice = '';
    try {
      s = await authLock(() => api.refresh());
    } catch (e) {
      if (e.status !== 401) notice = 'Session restoration unavailable. Sign in to continue.';
    }
    if (!this.mounted || g !== this.generation) return;
    try {
      if (s) {
        await this.accept(s);
        await this.loadCatalog();
        let code;
        try {
          code = sessionStorage.getItem('iqraverse-exam:' + s.user.id);
        } catch {}
        if (exams[code]) await this.choose(code, false);
        await this.restoreMock();
      }
    } catch (e) {
      notice = message(e);
    } finally {
      const route = this.resolve(location.pathname);
      history.replaceState(null, '', route);
      await this.set({ ready: true, route, notice });
      this.task = false;
      if (this.state.user && !notice) await this.run(() => this.loadRoute(route));
    }
  };
  loadLearning = async (fn, id) => {
    let data, error;
    await this.run(async () => {
      try {
        data = await this.call(fn, id);
      } catch (e) {
        error = e;
      }
    });
    if (error) throw error;
    if (data === undefined) throw Error('Learning request not completed. Please retry.');
    return data;
  };
  // Discover authenticated capabilities before loading the published exam catalog.
  loadCatalog = async () => {
    if (this.state.role !== 'student') return;
    let info;
    try {
      info = await detectCapabilities(() => this.call(api.capabilities));
    } catch (e) {
      await this.set({ capabilities: null, capabilityState: 'error', variants: [], loaded: false });
      throw e;
    }
    await this.set(info);
    if (info.capabilities?.catalog === false) {
      await this.set({ variants: [], loaded: true });
      return;
    }
    const variants = await this.call(api.variants);
    if (!Array.isArray(variants)) throw Error('Invalid exam catalog response.');
    await this.set({ variants, loaded: true });
  };
  // Update a student name only when the backend supports it; validate the returned identity.
  saveProfileName = (value) =>
    this.run(async () => {
      if (
        this.state.role !== 'student' ||
        this.state.mockLocked ||
        this.state.capabilityState !== 'ready'
      )
        return;
      const name = displayNameInput(value),
        previous = this.state.user;
      if (name === previous.displayName) {
        await this.set({ notice: 'Your name is unchanged.' });
        return;
      }
      const u = validateUpdatedProfile(await this.call(api.updateMe, name), previous, name);
      await this.set({ user: u, notice: 'Profile updated successfully.' });
    });
  login = async (form) => {
    await this.run(async () => {
      const s = await authLock(() =>
        api.login({ email: form.get('email'), password: form.get('password') })
      );
      await this.accept(s);
      await this.set({
        code: null,
        variant: null,
        subjects: [],
        attempt: null,
        result: null,
        history: [],
        progress: null,
        loaded: false,
      });
      await this.routeTo(this.state.role === 'student' ? '/student/select' : '/' + this.state.role);
      await this.loadCatalog();
      if (await this.restoreMock()) await this.routeTo('/student/mocks', true);
    });
  };
  googleLogin = async (idToken) => {
    await this.run(async () => {
      const s = await authLock(() => api.googleLogin(idToken));
      await this.accept(s);
      await this.set({
        code: null,
        variant: null,
        subjects: [],
        attempt: null,
        result: null,
        history: [],
        progress: null,
        loaded: false,
      });
      await this.routeTo(this.state.role === 'student' ? '/student/select' : '/' + this.state.role);
      await this.loadCatalog();
      if (await this.restoreMock()) await this.routeTo('/student/mocks', true);
    });
  };
  register = async (form) => {
    await this.run(async () => {
      await api.register({
        displayName: String(form.get('name')).trim(),
        email: String(form.get('email')).trim(),
        password: form.get('password'),
      });
      await this.routeTo('/verify');
      await this.set({
        notice: 'Your account has been created. Verify your email before signing in.',
      });
    });
  };
  // Restore saved secure-mock state before allowing ordinary student navigation.
  restoreMock = async () => {
    if (this.state.role !== 'student') return false;
    const record = readMock(this.state.user.id);
    if (!record) return false;
    const v = this.state.variants.find((x) => x.id === record.variantId);
    if (v && this.state.variant?.id !== v.id) await this.choose(v.examCode, false, v.id);
    else if (!v) await this.set({ code: 'NSCT', variant: null, subjects: [] });
    await this.set({ mockLocked: true });
    return true;
  };
  signOut = (destination) => {
    if (this.state.mockLocked) return;
    return this.run(async () => {
      await authLock(async () => {
        if (!this.token || Date.now() >= this.expires - 30000) {
          const s = await api.refresh();
          if (s.user?.id !== this.state.user?.id) throw Error('Account changed in another tab.');
          await this.accept(s);
        }
        await api.logout(this.token);
      });
      this.token = null;
      this.expires = 0;
      this.retryCreate = null;
      await this.set({ ...initial(), ready: true, busy: true });
      await this.routeTo(destination === '/recovery' ? '/recovery' : '/login');
    });
  };
  // Load the selected published exam variant and its syllabus before switching study scope.
  choose = async (code, navigate = true, variantId) => {
    const variant =
      this.state.variants.find((v) => v.examCode === code && (!variantId || v.id === variantId)) ||
      null;
    let subjects = [];
    if (variant) subjects = await this.call(api.subjects, variant.id, variant.activeSyllabusId);
    if (!Array.isArray(subjects)) throw Error('Invalid syllabus response.');
    this.retryCreate = null;
    await this.set({
      code,
      variant,
      subjects,
      subject: 'all',
      chapter: '',
      topic: 'all',
      attempt: null,
      index: 0,
      answers: {},
      result: null,
      resultItems: [],
      history: [],
      cursor: null,
      historyMode: 'practice',
      historyLoaded: false,
      historyError: '',
      progressMode: 'practice',
      progressError: '',
      progress: null,
      learningEntry: null,
    });
    try {
      sessionStorage.setItem('iqraverse-exam:' + this.state.user.id, code);
    } catch {}
    if (navigate) {
      await this.routeTo('/student');
      await this.loadRoute('/student');
    }
  };
  selectExam = (code) => this.run(() => this.choose(code));
  go = (path, replace = false) => {
    if (this.state.mockLocked) {
      history.replaceState(null, '', '/student/mocks');
      return;
    }
    return this.run(async () => {
      await this.routeTo(path, replace);
      await this.loadRoute(this.state.route);
    });
  };
  // Load the server data needed for the active route.
  loadRoute = async (route) => {
    if (!this.state.user) return;
    if (
      this.state.role === 'admin' &&
      ['/admin/audit', '/admin/questions', '/admin/reviews'].includes(route)
    )
      await this.loadAdmin();
    if (
      (route === '/student/results' || route === '/student') &&
      this.state.variant &&
      !unavailableFeature(this.state.capabilities, 'results')
    )
      await this.loadHistory();
    if (
      (route === '/student/progress' || route === '/student' || route === '/student/exams') &&
      this.state.variant &&
      !unavailableFeature(this.state.capabilities, 'progress')
    )
      await this.loadProgress(route === '/student/progress' ? this.state.progressMode : 'all');
    if (route === '/assessment' && this.state.variant) {
      let id;
      try {
        id = sessionStorage.getItem(this.resumeKey());
      } catch {}
      if (id) await this.resume(id);
    }
  };
  // Keep practice recovery scoped to the current account and exam variant in this browser tab.
  resumeKey = () => `iqraverse-practice:${this.state.user?.id}:${this.state.variant?.id}`;
  remember = (id) => {
    try {
      sessionStorage.setItem(this.resumeKey(), id);
    } catch {}
  };
  resume = async (id) => {
    const a = await this.call(api.attempt, id);
    if (a.variantId !== this.state.variant?.id || a.mode !== 'practice')
      throw Error('Attempt belongs to a different exam.');
    await this.set({ attempt: a, index: 0, answers: answersOf(a), result: null, resultItems: [] });
    if (a.status !== 'active') {
      const r = await this.call(api.result, a.id);
      await this.set({ result: r, resultItems: a.items });
    }
  };
  // Build the quiz request from the current syllabus filters; the server chooses the questions.
  start = () =>
    this.run(async () => {
      const { variant, subjects, subject, chapter, topic, difficulty, count } = this.state;
      const body = buildQuiz(
        variant,
        practiceSubjects(subjects, subject, chapter),
        subject,
        topic,
        difficulty,
        Number(count)
      );
      const signature = JSON.stringify(body);
      if (this.retryCreate && this.retryCreate.signature !== signature)
        throw Error('Previous creation outcome unknown. Retry with the same selection first.');
      const key = this.retryCreate?.key || crypto.randomUUID();
      this.retryCreate = { key, signature };
      try {
        const a = await this.call(api.custom, body, key);
        this.retryCreate = null;
        await this.set({
          attempt: a,
          index: 0,
          answers: answersOf(a),
          result: null,
          resultItems: [],
        });
        this.remember(a.id);
        await this.routeTo('/assessment');
      } catch (e) {
        if (e.status && e.status < 500) this.retryCreate = null;
        throw e;
      }
    });
  // Persist the selected answer on the backend before updating confirmed saved answers.
  answer = (option) =>
    this.run(async () => {
      const a = this.state.attempt,
        item = a.items[this.state.index];
      await this.call(api.answer, a.id, item.id, option);
      await this.set({ answers: { ...this.state.answers, [item.id]: option } });
    });
  // Submit saved practice answers for server grading.
  submit = (confirmed = false) =>
    this.run(async () => {
      if (confirmed !== true && !window.confirm('Submit saved answers for grading?')) return;
      const a = this.state.attempt;
      if (!a) return;
      const r = await this.call(api.submit, a.id);
      await this.set({ result: r, resultItems: a.items });
    });
  // Fetch paginated history within the selected variant, syllabus edition and mode.
  loadHistory = async (more = false, mode = this.state.historyMode) => {
    const v = this.state.variant;
    if (!v) return;
    const cursor = more ? this.state.cursor : null;
    await this.set({
      historyMode: mode,
      historyError: '',
      ...(more ? {} : { history: [], cursor: null, historyLoaded: false }),
    });
    try {
      const h = scopedHistory(await this.call(api.history, historyScope(v, mode, cursor)), v, mode);
      if (
        this.state.variant?.id !== v.id ||
        this.state.variant?.activeSyllabusId !== v.activeSyllabusId
      )
        return;
      const rows = more ? [...this.state.history, ...h.items] : h.items;
      await this.set({
        history: [...new Map(rows.map((r) => [r.attemptId, r])).values()],
        cursor: h.nextCursor,
        historyLoaded: true,
        result: null,
        resultItems: [],
      });
    } catch (e) {
      if (this.state.variant?.id === v.id) await this.set({ historyError: message(e) });
    }
  };
  openResult = (id) =>
    this.run(async () => {
      const a = await this.call(api.attempt, id),
        r = await this.call(api.result, id),
        v = this.state.variant;
      if (
        a.id !== id ||
        r.attemptId !== id ||
        a.status === 'active' ||
        r.variantId !== v?.id ||
        r.syllabusVersionId !== v.activeSyllabusId ||
        r.mode !== this.state.historyMode ||
        a.variantId !== r.variantId ||
        a.syllabusVersionId !== r.syllabusVersionId ||
        a.mode !== r.mode
      )
        throw Error('Result does not match this assessment selection.');
      await this.set({ result: r, resultItems: a.items });
    });
  // Validate topic analytics against the current published exam and assessment mode.
  loadProgress = async (mode = this.state.progressMode) => {
    const v = this.state.variant;
    if (!v) return;
    await this.set({ progressMode: mode, progress: null, progressError: '' });
    try {
      const p = scopedProgress(
        await this.call(api.progress, v.id, { syllabusVersionId: v.activeSyllabusId, mode }),
        v,
        mode
      );
      if (
        this.state.variant?.id === v.id &&
        this.state.variant?.activeSyllabusId === v.activeSyllabusId
      )
        await this.set({ progress: p });
    } catch (e) {
      if (this.state.variant?.id === v.id) await this.set({ progressError: message(e) });
    }
  };
  // Shared site navigation and account actions; page-specific content belongs in the views below.
  header() {
    const { role, user, code, busy, mockLocked, route } = this.state;
    return (
      <>
        <ThemeBoot />
        <header className={user ? 'top newTop' : 'top newTop publicTop'}>
          <button
            className="brand newBrand"
            disabled={mockLocked}
            onClick={() => this.go(role ? '/' + role : '/')}
          >
            <BookMark />
            <span>IqraVerse</span>
          </button>
          {role === 'student' && (
            <StudentNav route={route} code={code} go={this.go} busy={busy} locked={mockLocked} />
          )}
          {!user && (
            <details
              key={route}
              className="mobilePublicNav"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector('summary')?.focus();
                }
              }}
            >
              <summary aria-label="Navigation menu">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </summary>
              <nav
                aria-label="Mobile navigation"
                onClick={(e) => {
                  if (e.target.closest('button')) e.currentTarget.parentElement.open = false;
                }}
              >
                {this.nav('Exams', '/student/select', true)}
                {this.nav('Courses', '/courses', true)}
                {this.nav('Roadmap', '/roadmap', true)}
                {this.nav('Sign in', '/login', true)}
                {this.nav('Create account', '/register')}
              </nav>
            </details>
          )}
          <nav className="newTopActions" aria-label="Account and primary navigation">
            {user ? (
              <>
                {role === 'student' ? (
                  <>
                    <button
                      type="button"
                      className="examSwitchNew"
                      disabled={busy || mockLocked}
                      onClick={() => this.go('/student/select')}
                    >
                      <Glyph name="cap" size={18} />
                      <span>{code || 'Choose exam'}</span>
                      <Glyph name="chevron" size={14} />
                    </button>
                    <ProfileMenu
                      user={user}
                      go={this.go}
                      signOut={this.signOut}
                      busy={busy}
                      locked={mockLocked}
                      route={route}
                    />
                  </>
                ) : (
                  <>
                    {this.nav('Dashboard', '/' + role, true)}
                    {this.nav('Roadmap', '/roadmap', true)}
                    <span className="accountChip">{roleLabel[role]}</span>
                    <Button disabled={busy || mockLocked} secondary onClick={this.signOut}>
                      Sign out
                    </Button>
                  </>
                )}
              </>
            ) : (
              <>
                {this.nav('Exams', '/student/select', true)}
                {this.nav('Courses', '/courses', true)}
                {this.nav('Roadmap', '/roadmap', true)}
                {this.nav('Sign in', '/login', true)}
                {this.nav('Create account', '/register')}
              </>
            )}
          </nav>
        </header>
      </>
    );
  }
  footer() {
    return (
      <footer>
        <strong>IqraVerse.</strong>
        <span>Independent learning · Exam preparation</span>
      </footer>
    );
  }
  examCards(studentChoice = false) {
    return (
      <div className="examGrid choiceGrid">
        {Object.entries(exams).map(([code, e], i) => (
          <button
            disabled={this.state.busy}
            key={code}
            className="examCard"
            onClick={() =>
              this.state.role === 'student' ? this.selectExam(code) : this.go('/login')
            }
            style={{ '--exam': e.color }}
          >
            <div className="examNumber">
              0{i + 1} / {e.tag}
            </div>
            <div className="examCode">
              {code}
              <span>↗</span>
            </div>
            <p>{e.name}</p>
            <small>
              {this.state.loaded
                ? this.state.variants.some((v) => v.examCode === code)
                  ? studentChoice
                    ? 'Available now'
                    : 'Published syllabus available'
                  : studentChoice
                    ? 'Coming soon'
                    : 'Awaiting backend publication'
                : 'Explore pathway'}
            </small>
          </button>
        ))}
      </div>
    );
  }
  // Student exam selection screen; availability is based on the published catalog.
  examChoice() {
    const { loaded, busy, variants } = this.state;
    return (
      <div className="section choicePage stack">
        <div className="eyebrow">Your learning pathway</div>
        <h2>What are you preparing for?</h2>
        <p>Choose your exam to begin your preparation.</p>

        <div className="examGrid choiceGrid refinedChoiceGrid">
          {Object.entries(exams).map(([code, e], i) => {
            const available = loaded && variants.some((v) => v.examCode === code);
            return (
              <button
                type="button"
                key={code}
                disabled={busy}
                className="examCard refinedExamCard"
                data-exam={code}
                onClick={() => this.selectExam(code)}
                style={{ '--exam': e.color }}
              >
                <span className="refinedExamIcon">
                  {code === 'NSCT' || code === 'MDCAT' ? (
                    <svg
                      width="30"
                      height="30"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {code === 'NSCT' ? (
                        <path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18" />
                      ) : (
                        <>
                          <path d="M4 3H2v6a5 5 0 0 0 10 0V3h-2M7 14v3a5 5 0 0 0 10 0v-3" />
                          <circle cx="17" cy="11" r="3" />
                        </>
                      )}
                    </svg>
                  ) : (
                    <Glyph name={code === 'NAT' ? 'cap' : 'book'} size={30} />
                  )}
                </span>

                <span className="refinedExamInfo">
                  <span className="examNumber">
                    0{i + 1} / {e.tag}
                  </span>
                  <strong className="refinedExamCode">{code}</strong>
                  <span className="refinedExamName">{e.name}</span>
                  <span className={'refinedExamStatus' + (available ? ' available' : '')}>
                    {available ? (
                      <span aria-hidden="true">✓</span>
                    ) : (
                      <Glyph name="clock" size={13} />
                    )}
                    {loaded
                      ? available
                        ? 'Available now'
                        : 'Coming soon'
                      : 'Checking availability'}
                  </span>
                </span>

                <span className="refinedExamArrow">
                  <Glyph name="arrow" size={21} />
                </span>
              </button>
            );
          })}
        </div>

        {!busy && (!loaded || !variants.length) && (
          <Button secondary onClick={() => this.run(() => this.loadCatalog())}>
            Try again
          </Button>
        )}
      </div>
    );
  }
  home() {
    return (
      <>
        <section className="hero">
          <div>
            <div className="eyebrow">
              <i /> NSCT preparation starts here
            </div>
            <h1>
              Know what to study.
              <br />
              <em>Know where you stand.</em>
            </h1>
            <p>
              Build your skills with focused practice and clear feedback. Mock exams will be enabled
              after backend approval. One learning space for NSCT, MDCAT, NAT and IELTS.
            </p>
            <div className="actions">
              {this.nav('Start free preparation →', '/student/exams')}
              {this.nav('Explore course library', '/courses', true)}
            </div>
            <div className="trust">
              Independent learning · Exam-specific practice · Clear results
            </div>
          </div>
          <div className="heroArt">
            <div className="artTop">
              <Tag>NSCT · study plan</Tag>
              <span>01 / 04</span>
            </div>
            <h2>Your next session</h2>
            <div className="artRow">
              <span>01</span>
              <div>
                <b>Understand the topic</b>
                <small>Problem solving & analytical skills</small>
              </div>
            </div>
            <div className="artRow">
              <span>02</span>
              <div>
                <b>Practice with purpose</b>
                <small>Choose a subject and difficulty</small>
              </div>
            </div>
            <div className="artRow">
              <span>03</span>
              <div>
                <b>Review your results</b>
                <small>Turn mistakes into a study plan</small>
              </div>
            </div>
            <div className="artFoot">
              <span>Server-owned tests</span>
              <span>Publication required</span>
            </div>
          </div>
        </section>
        <section className="section">
          <div className="eyebrow">Find your pathway</div>
          <h2>Four exams. Four focused experiences.</h2>
          <p>Start with the syllabus for your target exam, then practice at your own pace.</p>
          {this.examCards()}
        </section>
        <section className="section">
          <h2>Make every study session count.</h2>
          <div className="grid3">
            {[
              ['01', 'Explore the syllabus', 'Find subjects and topics without scattered notes.'],
              ['02', 'Practice deliberately', 'Build your own quiz or try a timed mock.'],
              ['03', 'Understand mistakes', 'Review answers and identify topics worth revisiting.'],
            ].map((x) => (
              <Panel key={x[0]}>
                <span className="number">{x[0]}</span>
                <h3>{x[1]}</h3>
                <p>{x[2]}</p>
              </Panel>
            ))}
          </div>
        </section>
        <section className="section futureBanner">
          <div>
            <Tag>Coming at 60% & 100%</Tag>
            <h2>More ways to learn are planned.</h2>
            <p>
              AI-assisted study, wider exam coverage and a simulated course marketplace are planned,
              subject to feasibility and review.
            </p>
          </div>
          {this.nav('View product roadmap', '/roadmap', true)}
        </section>
      </>
    );
  }
  auth() {
    const page = this.state.route.slice(1);
    return (
      <AccountAccess
        googleLogin={this.googleLogin}
        page={page}
        busy={this.state.busy}
        showPassword={this.state.showPassword}
        togglePassword={() => this.setState((s) => ({ showPassword: !s.showPassword }))}
        submit={(form) => (page === 'register' ? this.register(form) : this.login(form))}
        navigate={(path) => this.go(path)}
        notice={this.state.notice}
      />
    );
  }
  shell(role, title, desc, body) {
    return (
      <div className={'shell ' + (role === 'student' ? 'studentShell' : '')}>
        {role !== 'student' && (
          <aside>
            <div className="eyebrow">{roleLabel[role]} workspace</div>
            {links[role].map(([n, p]) => (
              <button
                disabled={this.state.busy}
                key={p}
                className={this.state.route === p ? 'active' : ''}
                onClick={() => this.go(p)}
              >
                {n}
                <span>â€º</span>
              </button>
            ))}
          </aside>
        )}
        <main className="workspace">
          {!(role === 'student' && this.state.route === '/student') && (
            <div className="heading">
              <div className="eyebrow">
                {role === 'student' ? 'Learning workspace' : role + ' workspace'}
              </div>
              <h2>{title}</h2>
              <p>{desc}</p>
            </div>
          )}
          {body}
        </main>
      </div>
    );
  }
  blocked(text) {
    return (
      <Panel>
        <Tag>Not available yet</Tag>
        <h3>{text}</h3>
        <Note>No demo data is used. This operation requires a published backend capability.</Note>
      </Panel>
    );
  }
  catalogStatus() {
    return (
      <>
        {!this.state.variant && this.blocked('No published syllabus for ' + this.state.code)}
        {this.state.variants.filter((v) => v.examCode === this.state.code).length > 1 && (
          <Field label="Published variant">
            <select
              disabled={this.state.busy}
              value={this.state.variant?.id || ''}
              onChange={(e) => this.run(() => this.choose(this.state.code, false, e.target.value))}
            >
              {this.state.variants
                .filter((v) => v.examCode === this.state.code)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.syllabusEdition}
                  </option>
                ))}
            </select>
          </Field>
        )}
      </>
    );
  }
  // Open a published learning topic from the syllabus, retaining exam scope and mock restrictions.
  learnFromSyllabus = (subjectId, topicId) =>
    this.run(async () => {
      if (
        this.state.mockLocked ||
        this.state.role !== 'student' ||
        this.state.code !== 'NSCT' ||
        unavailableFeature(this.state.capabilities, 'learn')
      )
        return;
      const { variant, subjects } = this.state;
      const topic = subjects.find((s) => s.id === subjectId)?.topics.find((t) => t.id === topicId);
      if (!variant || !topic) throw Error('This syllabus topic is not available.');
      const entry = { subjectId, topicId, lessons: null, detail: null, error: '', blocked: false };
      try {
        entry.lessons = lessonSummaries(await this.call(api.lessons, topicId), topicId);
        if (entry.lessons.length)
          entry.detail = lessonDetail(
            await this.call(api.lesson, entry.lessons[0].id),
            entry.lessons[0]
          );
      } catch (e) {
        if (this.state.role !== 'student') throw e;
        entry.error = learningError(e);
        entry.blocked = e?.status === 409 && e.code === 'ACTIVE_SECURE_MOCK';
        if (entry.blocked) {
          entry.lessons = null;
          entry.detail = null;
        }
      }
      if (
        this.state.variant?.id !== variant.id ||
        this.state.variant?.activeSyllabusId !== variant.activeSyllabusId ||
        this.state.mockLocked
      )
        return;
      await this.set({ learningEntry: entry });
      await this.routeTo('/student/learn');
    });
  // Render the searchable syllabus and connect learning and practice actions.
  syllabus() {
    const { variant, subjects, subject, busy, code, progress, capabilities } = this.state;
    return (
      <div className="stack productSyllabus">
        {this.catalogStatus()}
        {variant && (
          <SyllabusExplorer
            key={variant.id + ':' + variant.activeSyllabusId}
            variant={variant}
            subjects={subjects}
            preferredSubject={subject}
            progress={progress}
            busy={busy}
            canLearn={code === 'NSCT' && !unavailableFeature(capabilities, 'learn')}
            canPractice={code === 'NSCT' && !unavailableFeature(capabilities, 'practice')}
            onLearn={this.learnFromSyllabus}
            onPractice={(subjectId, topicId) => {
              if (!this.state.mockLocked && !this.state.busy)
                this.setState({ subject: subjectId, chapter: '', topic: topicId }, () =>
                  this.go('/student/practice')
                );
            }}
          />
        )}
      </div>
    );
  }

  // BUILD MY QUIZ — configuration only. The assessment screen is separate.
  practice() {
    const { variant, subjects, subject, chapter, topic, count, difficulty, code, busy } =
      this.state;

    // Keep the existing syllabus filters and request validation.
    const chapters = practiceChapters(subjects, subject);
    const options = practiceSubjects(subjects, subject, chapter).flatMap((s) => s.topics);
    const eligibleTopics = options.filter((t) => topic === 'all' || t.id === topic);
    const validCount =
      Number.isInteger(Number(count)) && Number(count) >= 1 && Number(count) <= 100;
    const chosenSubject = subjects.find((s) => s.id === subject);
    const chosenTopic = options.find((t) => t.id === topic);
    const difficultyLabel = difficulty[0].toUpperCase() + difficulty.slice(1);

    // Summary reflects the selected scope, not the number of published MCQs.
    const summary = (
      <div className="qbSummaryContent">
        <div className="qbMetrics">
          <div>
            <strong>{validCount ? Number(count) : '—'}</strong>
            <small>Questions</small>
          </div>
          <div>
            <strong>{difficultyLabel}</strong>
            <small>Difficulty</small>
          </div>
          <div>
            <Glyph name="clock" size={25} />
            <strong className="qbUntimedValue">Untimed</strong>
          </div>
        </div>
        <dl className="qbSummaryList">
          {[
            ['book', 'Subject', chosenSubject?.name || 'All subjects'],
            ['layers', 'Chapter', chapter || 'All chapters'],
            ['target', 'Topic', chosenTopic?.name || 'All selected topics'],
            ['chart', 'Matching syllabus topics', eligibleTopics.length],
          ].map(([icon, label, value]) => (
            <div key={label}>
              <dt>
                <Glyph name={icon} size={19} />
                <span>{label}</span>
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="qbAvailability">
          Question availability depends on your selection. If there are too few questions, choose a
          broader topic range or a smaller number.
        </p>
      </div>
    );

    return (
      <>
        {this.catalogStatus()}
        {variant && code === 'NSCT' ? (
          <div className="quizBuilderV2">
            {/* Page heading and untimed practice indicator */}
            <div className="qbHeading">
              <div>
                <div className="eyebrow">Learning workspace</div>
                <h2>Build my quiz</h2>
                <p>Create a practice quiz at your own pace.</p>
              </div>
              <span className="qbMode">
                <Glyph name="clock" size={20} />
                Untimed practice
              </span>
            </div>

            <div className="qbLayout">
              <Panel className="qbConfig">
                <div className="qbPanelHeading">
                  <Glyph name="target" size={27} />
                  <div>
                    <h3>Configure your quiz</h3>
                    <p>Choose what to practise and set the question details.</p>
                  </div>
                </div>

                {/* 01 — Study scope. Changing parent filters resets dependent selections. */}
                <section className="qbSection">
                  <div className="qbSectionHeading">
                    <span>01</span>
                    <div>
                      <h4>Study scope</h4>
                      <p>Select the subject, chapter and topic.</p>
                    </div>
                  </div>
                  <div className="qbScope">
                    <Field label="Subject">
                      <select
                        disabled={busy}
                        value={subject}
                        onChange={(e) =>
                          this.setState({ subject: e.target.value, chapter: '', topic: 'all' })
                        }
                      >
                        <option value="all">All subjects</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Chapter">
                      <select
                        disabled={busy}
                        value={chapter}
                        onChange={(e) => this.setState({ chapter: e.target.value, topic: 'all' })}
                      >
                        <option value="">All chapters</option>
                        {chapters.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <div className="qbTopicField">
                      <Field label="Topic">
                        <select
                          disabled={busy}
                          value={topic}
                          onChange={(e) => this.setState({ topic: e.target.value })}
                        >
                          <option value="all">All topics in selection</option>
                          {options.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                  </div>
                </section>

                {/* 02 — Difficulty. Native radio inputs provide keyboard selection. */}
                <fieldset className="qbSection qbDifficultySection">
                  <legend className="qbSrOnly">Difficulty</legend>
                  <div className="qbSectionHeading">
                    <span>02</span>
                    <div>
                      <h4>Difficulty</h4>
                      <p>Choose the question difficulty level.</p>
                    </div>
                  </div>
                  <div className="qbDifficulties">
                    {['easy', 'medium', 'hard', 'mixed'].map((d) => (
                      <label
                        key={d}
                        className={'qbDifficulty' + (difficulty === d ? ' selected' : '')}
                      >
                        <input
                          type="radio"
                          name="quiz-difficulty"
                          value={d}
                          checked={difficulty === d}
                          disabled={busy}
                          onChange={() => this.setState({ difficulty: d })}
                        />
                        <span>{d[0].toUpperCase() + d.slice(1)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {/* 03 — Requested question count. Existing 1–100 limit remains. */}
                <section className="qbSection">
                  <div className="qbSectionHeading">
                    <span>03</span>
                    <div>
                      <h4>Number of questions</h4>
                      <p>Set how many questions you want to attempt.</p>
                    </div>
                  </div>
                  <div className="qbCountRow">
                    <input
                      aria-label="Number of questions"
                      disabled={busy}
                      type="number"
                      min="1"
                      max="100"
                      step="1"
                      value={count}
                      onChange={(e) => this.setState({ count: e.target.value })}
                    />
                    <small>1–100 questions</small>
                  </div>
                  <div className="qbPresets" aria-label="Quick question counts">
                    {[5, 10, 20, 50, 100].map((n) => (
                      <button
                        type="button"
                        key={n}
                        aria-pressed={Number(count) === n}
                        disabled={busy}
                        onClick={() => this.setState({ count: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  {!validCount && <Note>Enter a whole number from 1 to 100.</Note>}
                </section>
              </Panel>

              {/* Review panel: collapsible on mobile; actions always visible. */}
              <Panel className="qbReview">
                <div className="qbDesktopSummary">
                  <div className="qbPanelHeading">
                    <Glyph name="quiz" size={27} />
                    <div>
                      <h3>Quiz summary</h3>
                      <p>Review your settings before starting.</p>
                    </div>
                  </div>
                  {summary}
                </div>
                <details className="qbMobileSummary">
                  <summary>
                    <Glyph name="quiz" size={22} />
                    Quiz summary
                    <Glyph name="chevron" size={18} />
                  </summary>
                  {summary}
                </details>
                <div className="qbActions">
                  <Button
                    disabled={busy || !eligibleTopics.length || !validCount}
                    onClick={this.start}
                  >
                    {busy ? 'Preparing quiz…' : 'Start practice →'}
                  </Button>
                  {this.nav('Resume saved practice', '/assessment', true)}
                </div>
              </Panel>
            </div>
          </div>
        ) : (
          this.blocked('Practice requires a published NSCT syllabus and approved questions')
        )}
      </>
    );
  }

  // PRACTICE SESSION — untimed questions, saved answers and submission.
  // Keep server-owned grading, persistence and submission handlers unchanged.

  // PRACTICE SESSION - UI only; saving and grading remain in existing handlers.
  assessment() {
    const { attempt, index, answers, result, busy, code } = this.state;
    if (result) return this.resultView(result);
    if (!attempt)
      return (
        <Panel>
          <Note>No saved attempt for this exam in this browser tab.</Note>
          {this.nav('Build a quiz', '/student/practice')}
        </Panel>
      );
    if (!attempt.items[index]) return this.blocked('No question returned');
    return (
      <PracticeSession
        key={attempt.id}
        attempt={attempt}
        index={index}
        answers={answers}
        code={code}
        busy={busy}
        onJump={(next) => {
          if (
            !this.state.busy &&
            Number.isInteger(next) &&
            next >= 0 &&
            next < attempt.items.length
          )
            this.setState({ index: next });
        }}
        onAnswer={this.answer}
        onSubmit={() => this.submit(true)}
      />
    );
  }
  // Results use the server-provided report; practice creation is the primary action only for practice results.
  resultView(r) {
    return (
      <AssessmentReport
        key={r.attemptId}
        result={r}
        items={this.state.resultItems}
        code={this.state.code}
        actions={
          <div className="actions">
            {this.nav('Dashboard', '/student', r.mode === 'practice')}
            {this.nav('History', '/student/results', true)}
            {this.nav('Build another quiz', '/student/practice', r.mode !== 'practice')}
          </div>
        }
      />
    );
  }
  historyView(compact = false) {
    const { variant, history, cursor, result, busy, historyLoaded, historyError, historyMode } =
      this.state;
    if (!compact && result)
      return (
        <>
          <Button secondary onClick={() => this.setState({ result: null, resultItems: [] })}>
            ← History
          </Button>
          {this.resultView(result)}
        </>
      );
    return variant ? (
      <HistoryPanel
        records={history}
        cursor={cursor}
        loaded={historyLoaded}
        error={historyError}
        busy={busy}
        mode={historyMode}
        onMode={(m) => this.run(() => this.loadHistory(false, m))}
        onRefresh={() => this.run(() => this.loadHistory())}
        onMore={() => this.run(() => this.loadHistory(true))}
        onOpen={this.openResult}
        compact={compact}
      />
    ) : (
      this.blocked('No published variant')
    );
  }
  progressView(compact = false) {
    const { variant, progress, progressError, progressMode, busy, subjects } = this.state;
    return variant ? (
      <TopicPanel
        progress={progress}
        error={progressError}
        busy={busy}
        mode={progressMode}
        onMode={(m) => this.run(() => this.loadProgress(m))}
        onRefresh={() => this.run(() => this.loadProgress())}
        subjects={subjects}
        onPractice={
          this.state.code === 'NSCT'
            ? (subject, topic) =>
                this.setState({ subject, chapter: '', topic }, () => this.go('/student/practice'))
            : null
        }
        compact={compact}
      />
    ) : (
      this.blocked('No published variant')
    );
  }
  // Student route dispatcher: chooses the relevant page and its backend capability gates.
  student() {
    const { route, code, user, variant, subjects } = this.state;
    if (route === '/student/select') return this.examChoice();
    let part = route.split('/')[2],
      title = 'Welcome, ' + user.displayName,
      body;
    const unavailable = unavailableFeature(this.state.capabilities, part);
    if (unavailable && !this.state.mockLocked)
      return this.shell(
        'student',
        title,
        'Independent learning and exam preparation.',
        <Panel>
          <h3>Not available yet</h3>
          <p>
            The server has not enabled {unavailable} for this release. Your saved data is not
            changed.
          </p>
          <Button secondary disabled={this.state.busy} onClick={() => window.location.reload()}>
            Check availability again
          </Button>
        </Panel>
      );
    switch (part) {
      case 'exams':
        title = code + ' Syllabus';
        body = this.syllabus();
        break;
      case 'learn':
        title = code + ' Learning Hub';
        body =
          code === 'NSCT' ? (
            <LearningHub
              key={variant ? variant.id + ':' + variant.activeSyllabusId : 'unpublished'}
              variant={variant}
              subjects={subjects}
              busy={this.state.busy}
              initialTopic={this.state.learningEntry}
              loadLessons={(topicId) => this.loadLearning(api.lessons, topicId)}
              loadLesson={(lessonId) => this.loadLearning(api.lesson, lessonId)}
              reload={() =>
                this.run(async () => {
                  await this.loadCatalog();
                  await this.choose('NSCT', false, variant?.id);
                })
              }
              practiceTopic={(subjectId, topicId) =>
                this.setState({ subject: subjectId, chapter: '', topic: topicId }, () =>
                  this.go('/student/practice')
                )
              }
            />
          ) : (
            this.blocked('Learning resources are being prepared for this exam')
          );
        break;
      case 'practice':
        title = 'Build my quiz';
        body = this.practice();
        break;
      case 'mocks':
        title = 'Mock Exams';
        body =
          code === 'NSCT' || this.state.mockLocked ? (
            <SecureMock
              key={user.id + ':' + (variant?.id || 'unpublished')}
              userId={user.id}
              variant={variant}
              subjects={subjects}
              call={this.call}
              reloadCatalog={() =>
                this.run(async () => {
                  await this.loadCatalog();
                  await this.choose('NSCT', false);
                })
              }
              lock={(mockLocked) => this.setState({ mockLocked })}
              back={() => this.go('/student')}
            />
          ) : (
            this.blocked('Mock exams for this pathway are not connected yet')
          );
        break;
      case 'results':
        title = 'Results & History';
        body = this.historyView();
        break;
      case 'progress':
        title = 'Topic Performance';
        body = this.progressView();
        break;
      case 'courses':
        title = 'My Courses';
        body = (
          <CoursesComingSoon
            busy={this.state.busy}
            learningAvailable={
              code === 'NSCT' &&
              Boolean(variant) &&
              !unavailableFeature(this.state.capabilities, 'learn')
            }
            navigate={(path) => this.go(path)}
          />
        );
        break;
      case 'profile':
        title = 'My Profile';
        body = (
          <StudentProfile
            canEditName={this.state.capabilityState === 'ready'}
            saveName={this.saveProfileName}
            user={user}
            code={code}
            examName={exams[code]?.name}
            variant={variant}
            busy={this.state.busy}
            navigate={(path) => this.go(path)}
            signOut={this.signOut}
            changePassword={() => this.signOut('/recovery')}
            refresh={() =>
              this.run(async () => {
                const u = await this.call(api.me);
                if (u?.id !== user.id || accountRole(u) !== this.state.role)
                  throw Error('Account changed. Sign in again.');
                await this.set({ user: u });
              })
            }
          />
        );
        break;
      default:
        body = (
          <>
            <StudyWelcome
              user={user}
              code={code}
              name={exams[code]?.name}
              variant={variant}
              subjects={subjects}
              go={this.go}
              history={this.state.history}
              historyLoaded={this.state.historyLoaded}
              historyError={this.state.historyError}
              historyMode={this.state.historyMode}
              progress={this.state.progress}
            />
            {this.catalogStatus()}
          </>
        );
    }
    return this.shell(
      'student',
      title,
      part === 'profile'
        ? 'Manage your account and learning preferences.'
        : part === 'courses'
          ? 'Build your knowledge through structured learning.'
          : part === 'progress'
            ? 'Understand your topic performance and plan what to revise next.'
            : part === 'results'
              ? 'Track your practice and mock exam progress in one place.'
              : part === 'mocks'
                ? 'Prepare under timed examination conditions.'
                : part === 'exams'
                  ? 'Explore the subjects and topics you need to prepare for your examination.'
                  : part === 'learn'
                    ? 'Choose a topic, read the lesson, then practice when you are ready.'
                    : 'Independent learning and exam preparation.',
      body
    );
  }
  // Staff staging inventory is separate from the student learning workspace.
  loadAdmin = async () => {
    const sources = await this.call(api.adminSources);
    if (!Array.isArray(sources)) throw Error('Invalid staging response.');
    await this.set({
      adminSources: sources,
      adminRecords: [],
      adminBatch: null,
      adminCursor: null,
    });
  };
  loadAdminRecords = async (batch, more = false) => {
    const r = await this.call(api.adminRecords, {
      batchId: batch,
      limit: 20,
      cursor: more ? this.state.adminCursor : undefined,
    });
    await this.set({
      adminBatch: batch,
      adminRecords: more ? [...this.state.adminRecords, ...r.items] : r.items,
      adminCursor: r.nextCursor,
    });
  };
  adminView() {
    const {
      adminSources: sources,
      adminRecords: records,
      adminBatch: batch,
      adminCursor: cursor,
      busy,
    } = this.state;
    return (
      <>
        <Panel>
          <h3>NSCT staging inventory</h3>
          <Note>
            Read-only metadata. Quarantined material is not published or available to students.
          </Note>
          <Button secondary disabled={busy} onClick={() => this.run(() => this.loadAdmin())}>
            Reload sources
          </Button>
          {sources?.length === 0 && <Note>No imported sources found.</Note>}
          {sources?.map((s) => (
            <div key={s.id}>
              <h4>{s.title}</h4>
              <Tag>{s.rightsStatus}</Tag>
              {s.importBatches?.map((b) => (
                <div className="topicLine" key={b.id}>
                  <div>
                    {b.status} · Expected {b.expectedCount ?? '—'}
                    <small>
                      {b.counts
                        ?.map((c) => `${c.parserOutcome}/${c.reviewStatus}: ${c.count}`)
                        .join(' · ')}
                    </small>
                  </div>
                  <Button
                    secondary
                    disabled={busy || b.status !== 'completed'}
                    onClick={() => this.run(() => this.loadAdminRecords(b.id))}
                  >
                    View records
                  </Button>
                </div>
              ))}
            </div>
          ))}
        </Panel>
        {batch && (
          <Panel>
            <h3>Staging records</h3>
            {records.map((r) => (
              <div key={r.id} className="topicLine">
                <div>
                  {r.sourceRecordId}
                  <small>
                    Page {r.sourcePage ?? '—'} · {r.parserOutcome}
                  </small>
                </div>
                <Tag>{r.reviewStatus}</Tag>
              </div>
            ))}
            {!records.length && <Note>No records in this batch.</Note>}
            {cursor && (
              <Button
                disabled={busy}
                onClick={() => this.run(() => this.loadAdminRecords(batch, true))}
              >
                Load more
              </Button>
            )}
          </Panel>
        )}
      </>
    );
  }
  staff() {
    const { role, route, user } = this.state;
    const title = links[role].find((x) => x[1] === route)?.[0] || 'Overview';
    return this.shell(
      role,
      title,
      'Server-authorized account · local development',
      <>
        <Panel>
          <h3>{user.displayName}</h3>
          <Tag>{user.roles.join(', ')}</Tag>
          <p>Authenticated using the shared backend.</p>
        </Panel>
        {role === 'admin' && ['/admin/audit', '/admin/questions', '/admin/reviews'].includes(route)
          ? this.adminView()
          : this.blocked(
              role === 'admin'
                ? 'Remaining admin operations require reviewed API support'
                : 'Instructor approval, authoring and course APIs are pending'
            )}
      </>
    );
  }
  roadmap() {
    return (
      <main className="section productRoadmap stack">
        <div className="roadmapIntro">
          <span className="eyebrow">IqraVerse · Product roadmap</span>
          <h2>One platform. Four learning pathways.</h2>
          <p>
            NSCT, MDCAT, NAT and IELTS preparation, supported by instructor-led asynchronous
            courses. These are development targets, not claims of released features.
          </p>
          <div className="roadmapPathways">
            {Object.keys(exams).map((code) => (
              <Tag key={code}>{code}</Tag>
            ))}
          </div>
        </div>
        {['30%', '60%', '100%', 'Conditional'].map((phase) => (
          <section className="roadmapPhase" key={phase}>
            <div className="roadmapPhaseHead">
              <Tag>{phase === 'Conditional' ? 'Subject to feasibility' : phase + ' milestone'}</Tag>
              <h3>
                {
                  {
                    '30%': 'Core preparation',
                    '60%': 'Smarter study and wider coverage',
                    '100%': 'Complete and validate the product',
                    Conditional: 'Extensions under review',
                  }[phase]
                }
              </h3>
            </div>
            <div className="grid2">
              {futureFeatures
                .filter((x) => x[1] === phase)
                .map(([name, , description]) => (
                  <section className="panel roadmapItem" key={name}>
                    <h4>{name}</h4>
                    <p>{description}</p>
                  </section>
                ))}
            </div>
          </section>
        ))}
        <p className="roadmapNote">
          Milestones describe planned FYP scope. Content rights, review, exam-pattern evidence,
          provider availability, security, hardware and supervisor approval govern release. No real
          payments, official IELTS bands or guaranteed AI accuracy are promised.
        </p>
      </main>
    );
  }
  render() {
    const { ready, route, role, notice, busy } = this.state;
    if (!ready)
      return (
        <div className="section">
          <p>Loading IqraVerse…</p>
        </div>
      );
    const accountPage = ['/login', '/register', '/verify', '/recovery'].includes(route);
    let body =
      route === '/' ? (
        this.home()
      ) : ['/login', '/register', '/verify', '/recovery'].includes(route) ? (
        this.auth()
      ) : route === '/roadmap' ? (
        this.roadmap()
      ) : route === '/courses' ? (
        <div className="section">{this.blocked('Course library')}</div>
      ) : route === '/assessment' && role === 'student' ? (
        this.assessment()
      ) : role === 'student' ? (
        this.student()
      ) : role ? (
        this.staff()
      ) : (
        this.home()
      );
    return (
      <div className={this.state.mockLocked ? 'mockLocked' : accountPage ? 'accountPage' : ''}>
        {this.header()}
        {notice && !accountPage && (
          <div className="globalNotice" role="status">
            {notice}
          </div>
        )}
        {busy &&
          !accountPage &&
          !(
            route === '/assessment' &&
            role === 'student' &&
            this.state.attempt?.items?.[this.state.index] &&
            !this.state.result
          ) && (
            <div className="globalNotice" role="status">
              Contacting server…
            </div>
          )}
        {body}
        {this.footer()}
      </div>
    );
  }
}
