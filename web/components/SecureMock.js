'use client';
import React from 'react';
import { Glyph } from './Presentation.js';
import { api } from '../lib/api.js';
import { answersOf } from '../lib/live.js';
import { AssessmentReport } from './Performance.js';
import MockSession from './MockSession.js';
import MockRecovery, { mockRecoveryEnabled } from './MockRecovery.js';
import {
  mockKey,
  readMock,
  eligibleBlueprints,
  questionCount,
  clockSnapshot,
  secondsLeft,
  timerLabel,
  excursionTracker,
  validateMock,
} from '../lib/mock.js';
const Button = ({ children, secondary = false, ...props }) => (
  <button type="button" className={'button' + (secondary ? ' secondary' : '')} {...props}>
    {children}
  </button>
);
const Panel = ({ children }) => <section className="panel stack">{children}</section>;
// Secure mock coordinator. Server owns attempt validity, deadlines, integrity outcomes and grading.
export default class SecureMock extends React.Component {
  state = {
    blueprints: [],
    loading: false,
    error: '',
    consent: false,
    attempt: null,
    answers: {},
    index: 0,
    seconds: null,
    result: null,
    recovery: false,
    pending: 0,
    confirmSubmit: false,
    away: true,
    lostRecoveryOpen: false,
  };
  record = null;
  attempt = null;
  clock = null;
  track = null;
  working = false;
  alive = false;
  nextSync = 0;
  nextEvent = 0;
  screenAway = true;
  // Register browser visibility, fullscreen, focus and connectivity listeners for the active lifecycle.
  componentDidMount() {
    this.alive = true;
    this.record = readMock(this.props.userId);
    document.addEventListener('visibilitychange', this.observe);
    document.addEventListener('fullscreenchange', this.observe);
    window.addEventListener('focus', this.observe);
    window.addEventListener('blur', this.observe);
    window.addEventListener('online', this.tick);
    window.addEventListener('beforeunload', this.leave);
    this.interval = setInterval(this.tick, 500);
    if (this.record) {
      this.props.lock(true);
      this.setState({ recovery: true, pending: this.record.events?.length || 0 });
      if (this.record.attemptId) this.recover();
    } else this.load();
  }
  componentWillUnmount() {
    this.alive = false;
    clearInterval(this.interval);
    document.removeEventListener('visibilitychange', this.observe);
    document.removeEventListener('fullscreenchange', this.observe);
    window.removeEventListener('focus', this.observe);
    window.removeEventListener('blur', this.observe);
    window.removeEventListener('online', this.tick);
    window.removeEventListener('beforeunload', this.leave);
  }
  update = (patch) => {
    if (this.alive) this.setState(patch);
  };
  // Persist the recovery record in session storage so retries can reuse attempt and event identifiers.
  persist = (record) => {
    sessionStorage.setItem(mockKey(this.props.userId), JSON.stringify(record));
    this.record = record;
  };
  clear = () => {
    sessionStorage.removeItem(mockKey(this.props.userId));
    this.record = null;
    this.props.lock(false);
    this.update({ recovery: false, pending: 0 });
  };
  leave = (e) => {
    if (this.record) {
      e.preventDefault();
      e.returnValue = '';
    }
  };
  // Serialize asynchronous mock operations and report errors through the current view.
  run = async (fn) => {
    if (this.working || !this.alive) return;
    this.working = true;
    this.update({ loading: true, error: '' });
    try {
      await fn();
    } catch (e) {
      this.update({
        error:
          e?.code === 'ACTIVE_SECURE_MOCK'
            ? 'A previous mock is still active. Recover it from its original login session' +
              (mockRecoveryEnabled
                ? ' or use previous-examination recovery.'
                : '. This backend does not support lost-session recovery yet. Contact support.')
            : e?.message || 'Server request failed. Retry when connected.',
      });
    } finally {
      this.working = false;
      this.update({ loading: false });
    }
  };
  load = () =>
    this.run(async () => {
      if (!this.props.variant) return;
      const list = await this.props.call(
        api.blueprints,
        this.props.variant.id,
        this.props.variant.activeSyllabusId
      );
      this.update({ blueprints: eligibleBlueprints(list, this.props.variant) });
    });
  fullscreen = async () => {
    if (document.fullscreenElement) return;
    if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen)
      throw Error(
        'Fullscreen is unavailable. Use a supported desktop browser or an approved accommodation.'
      );
    await document.documentElement.requestFullscreen();
  };
  // Require consent and supported fullscreen before creating the server attempt.
  start = (b) =>
    this.run(async () => {
      if (!this.state.consent || this.record) return;
      await this.fullscreen();
      const record = {
        variantId: this.props.variant.id,
        blueprintId: b.id,
        key: crypto.randomUUID(),
        attemptId: null,
        events: [],
      };
      this.persist(record);
      this.props.lock(true);
      this.update({ recovery: true });
      await this.create(true);
    });
  // Use the saved creation key to retry without creating duplicate attempts.
  create = async (first = false) => {
    let a;
    try {
      a = await this.props.call(api.mock, this.record.blueprintId, this.record.key);
    } catch (e) {
      if (first && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)) {
        this.clear();
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      }
      throw e;
    }
    await this.accept(a);
  };
  recover = () =>
    this.run(async () => {
      if (!this.record) return;
      if (this.record.variantId !== this.props.variant?.id)
        throw Error(
          'Saved mock belongs to a different published variant. Contact the exam administrator; do not start another attempt.'
        );
      if (this.record.attemptId) await this.sync();
      else await this.create();
    });
  // Validate the returned attempt before synchronizing the displayed timer and saved answers.
  accept = async (raw) => {
    const a = validateMock(raw, this.props.variant, this.record.blueprintId);
    if (this.record.attemptId && a.id !== this.record.attemptId)
      throw Error('Attempt identity changed.');
    this.persist({ ...this.record, attemptId: a.id });
    this.attempt = a;
    this.update({
      attempt: a,
      answers: answersOf(a),
      index: Math.min(this.state.index, a.items.length - 1),
      recovery: false,
    });
    if (a.status !== 'active') {
      this.track = null;
      await this.finish();
      return;
    }
    this.clock = clockSnapshot(a, performance.now());
    if (!this.track)
      this.track = excursionTracker(a.integrity.policy.graceSeconds * 1000, () =>
        crypto.randomUUID()
      );
    this.nextSync = performance.now() + 10000;
    this.update({ seconds: secondsLeft(this.clock, performance.now()) });
    this.observe();
  };
  sync = async () => {
    const a = await this.props.call(api.attempt, this.record.attemptId);
    await this.accept(a);
  };
  // Retrieve the finalized server result and verify it belongs to the current attempt.
  finish = async () => {
    const r = await this.props.call(api.result, this.attempt.id);
    if (
      !r ||
      r.attemptId !== this.attempt.id ||
      r.mode !== 'mock' ||
      r.variantId !== this.attempt.variantId ||
      r.syllabusVersionId !== this.attempt.syllabusVersionId ||
      r.blueprintId !== this.attempt.blueprintId
    )
      throw Error('Invalid mock result response.');
    this.update({ result: r, confirmSubmit: false });
    this.clear();
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  };
  // Browser focus, visibility and fullscreen signals are deterrence inputs, not proof against OS capture.
  isAway = () => document.hidden || !document.fullscreenElement || !document.hasFocus();
  examDeterrence = (e) => {
    if (this.attempt?.status === 'active' && this.record) e.preventDefault();
  };
  examShortcut = (e) => {
    if (
      this.attempt?.status === 'active' &&
      this.record &&
      (e.ctrlKey || e.metaKey) &&
      ['c', 'x', 'v', 'p'].includes(e.key.toLowerCase())
    )
      e.preventDefault();
  };
  // Track continuous away periods using the existing integrity policy.
  observe = () => {
    if (!this.alive || !this.track || this.attempt?.status !== 'active' || !this.record) return;
    const away = this.isAway();
    if (away !== this.screenAway) {
      this.screenAway = away;
      this.update({ away, ...(away ? { confirmSubmit: false } : {}) });
    }
    const event = this.track(away, performance.now());
    if (event) {
      const events = [...(this.record.events || []), event];
      try {
        this.persist({ ...this.record, events });
      } catch {
        this.record = { ...this.record, events };
        this.update({
          error:
            'Browser storage unavailable. Keep this page open; reconnect to report pending events.',
        });
      }
      this.update({ pending: events.length });
    }
  };
  // Send the pending integrity event using its saved identifier so retries are consistent.
  report = async () => {
    const eventId = this.record?.events?.[0];
    if (!eventId) return;
    try {
      const r = await this.props.call(api.integrity, this.attempt.id, eventId);
      if (
        r?.attemptId !== this.attempt.id ||
        !['active', 'submitted', 'expired'].includes(r.status) ||
        !r.integrity?.policy?.required
      )
        throw Error('Invalid integrity response.');
      this.persist({ ...this.record, events: this.record.events.filter((e) => e !== eventId) });
      this.update({ pending: this.record.events.length });
      this.attempt = {
        ...this.attempt,
        status: r.status,
        integrity: r.integrity,
        completionReason: r.completionReason,
        serverTime: r.serverTime,
      };
      this.update({ attempt: this.attempt });
      if (r.status !== 'active') {
        this.track = null;
        await this.finish();
      } else {
        this.clock = clockSnapshot(this.attempt, performance.now());
      }
    } catch (e) {
      if (e.status === 409) await this.sync();
      throw e;
    }
  };
  // Update the displayed countdown and process scheduled synchronization and integrity reporting.
  tick = () => {
    if (!this.alive || !this.attempt || !this.record) return;
    this.observe();
    const now = performance.now();
    if (this.clock) this.update({ seconds: secondsLeft(this.clock, now) });
    if (this.working) return;
    if (this.attempt.status !== 'active') return;
    if (this.record.events?.length && now >= this.nextEvent) {
      this.nextEvent = now + 2500;
      this.run(this.report);
      return;
    }
    if (
      now >= this.nextSync ||
      (this.clock && secondsLeft(this.clock, now) === 0 && now >= this.nextSync - 8000)
    ) {
      this.nextSync = now + 10000;
      this.run(this.sync);
    }
  };
  // Allow answer changes only while the attempt and screen state permit them.
  answer = (option) =>
    this.run(async () => {
      if (
        this.isAway() ||
        this.state.confirmSubmit ||
        this.record.events?.length ||
        !this.clock ||
        secondsLeft(this.clock, performance.now()) === 0 ||
        this.attempt.status !== 'active'
      )
        return;
      const item = this.attempt.items[this.state.index];
      try {
        await this.props.call(api.answer, this.attempt.id, item.id, option);
      } catch (e) {
        if (e.status === 409) await this.sync();
        throw e;
      }
      this.update({ answers: { ...this.state.answers, [item.id]: option } });
    });
  // Finalize through the server; do not calculate an authoritative result in the browser.
  submit = () =>
    this.run(async () => {
      if (
        this.isAway() ||
        !this.state.confirmSubmit ||
        this.record.events?.length ||
        !this.clock ||
        secondsLeft(this.clock, performance.now()) === 0 ||
        this.attempt.status !== 'active'
      )
        return;
      await this.props.call(api.submit, this.attempt.id);
      await this.sync();
    });
  render() {
    const { variant, subjects } = this.props,
      {
        blueprints,
        loading,
        error,
        consent,
        attempt: a,
        answers,
        index,
        seconds,
        result,
        recovery,
        pending,
        away,
        confirmSubmit,
      } = this.state;
    const alert = error && (
      <p role="alert" className="mockWarning">
        {error}
      </p>
    );
    if (result)
      return (
        <AssessmentReport
          key={result.attemptId}
          result={result}
          items={a?.items || []}
          actions={<Button onClick={this.props.back}>Back to dashboard</Button>}
        />
      );
    if (a) {
      const policy = a.integrity.policy;
      const total = a.items.length;
      const answered = a.items.filter((item) => answers[item.id]).length;
      const count = a.integrity.countedViolations;
      const active = a.status === 'active';
      const blocked = away || pending > 0 || seconds === null || seconds === 0 || !active;
      // Recheck live conditions for every action, including a jump from review.
      // The original answer/submit methods also enforce these checks independently.
      const canInteract = () =>
        !this.working &&
        this.attempt?.status === 'active' &&
        !!this.record &&
        !this.record.events?.length &&
        !this.isAway() &&
        !!this.clock &&
        secondsLeft(this.clock, performance.now()) > 0;
      const go = (next) => {
        if (!canInteract() || next < 0 || next >= total) return;
        this.update({ index: next, confirmSubmit: false });
      };
      const retry = () => this.run(this.sync);
      return (
        <div
          className={`mockSecure examUX practiceSessionV2 psReviewV3 psPolishV4 mockSessionV1${loading && !blocked ? ' mockRoutineBusy' : ''}`}
          data-active={active}
          onCopy={this.examDeterrence}
          onCut={this.examDeterrence}
          onPaste={this.examDeterrence}
          onContextMenu={this.examDeterrence}
          onDragStart={this.examDeterrence}
          onKeyDownCapture={this.examShortcut}
        >
          <header className="examUXHeader">
            <div>
              <span className="tag">NSCT · Secure mock</span>
              <h2>
                Question {index + 1} of {total}
              </h2>
            </div>
            <div className="examUXStatus">
              <div className="practiceSaved">
                <strong>
                  {answered}/{total}
                </strong>
                <small>Answers saved</small>
              </div>
              <span className="mockClock" role="timer">
                {seconds === null ? '--:--:--' : timerLabel(seconds)}
              </span>
            </div>
          </header>
          <div
            className="examUXProgress"
            role="progressbar"
            aria-label="Saved answers"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={answered}
          >
            <i style={{ width: `${(100 * answered) / total}%` }} />
          </div>
          {error && (!confirmSubmit || away || !active) && (
            <div className="mockWarning" role="alert">
              {error}{' '}
              <Button secondary disabled={loading} onClick={retry}>
                Try again
              </Button>
            </div>
          )}
          {!active ? (
            <section className="panel examUXGate">
              <h2>Examination finalized</h2>
              <p>Your attempt has ended.</p>
              <Button disabled={loading} onClick={() => this.run(this.finish)}>
                View results
              </Button>
            </section>
          ) : away ? (
            <section className="panel examUXGate mockWarningGate" role="alert">
              <span className="examUXShield" aria-hidden="true">
                !
              </span>
              <h2>Examination locked</h2>
              <p>Return to fullscreen to continue your exam.</p>
              <div className="mockWarningCount">
                <small>Integrity warnings</small>
                <strong>
                  {count} / {policy.violationLimit}
                </strong>
                <div className="mockWarningSegments" aria-hidden="true">
                  {Array.from({ length: policy.violationLimit }, (_, i) => (
                    <i key={i} data-counted={i < count} />
                  ))}
                </div>
                <b>
                  {count >= policy.violationLimit
                    ? 'Warning limit reached. Waiting for server confirmation.'
                    : policy.violationLimit - count === 1
                      ? 'One more counted violation will end your exam.'
                      : `${policy.violationLimit - count} counted violations remaining before the exam ends.`}
                </b>
                {pending > 0 && <small>{pending} warning report(s) awaiting confirmation.</small>}
              </div>
              <Button
                disabled={loading}
                onClick={() =>
                  this.run(async () => {
                    await this.fullscreen();
                    this.observe();
                  })
                }
              >
                Return to fullscreen
              </Button>
              <small>Your examination timer is still running.</small>
            </section>
          ) : (
            <>
              <div className="examUXNotice mockSessionNotice" role="status">
                <strong>
                  Secure exam · {count}/{policy.violationLimit} warnings
                </strong>
                <small>
                  {pending > 0
                    ? 'Reporting integrity warning…'
                    : seconds === 0
                      ? 'Time ended. Waiting for server confirmation.'
                      : seconds === null
                        ? 'Checking exam time…'
                        : 'Remain in fullscreen.'}
                </small>
              </div>
              <MockSession
                key={a.id}
                attempt={a}
                index={index}
                answers={answers}
                busy={loading}
                blocked={blocked}
                reviewOpen={confirmSubmit}
                error={error}
                onAnswer={this.answer}
                onJump={go}
                onOpenReview={() => {
                  if (canInteract()) this.update({ confirmSubmit: true });
                }}
                onCloseReview={() => {
                  if (!this.working) this.update({ confirmSubmit: false });
                }}
                onSubmit={this.submit}
                onRetry={retry}
              />
            </>
          )}
        </div>
      );
    }
    if (mockRecoveryEnabled && this.state.lostRecoveryOpen)
      return (
        <MockRecovery
          call={this.props.call}
          record={this.record}
          onCancel={() => this.update({ lostRecoveryOpen: false })}
          onDone={(r) => {
            if (this.record?.attemptId && this.record.attemptId !== r.attemptId) return;
            this.track = null;
            this.clear();
            this.update({ result: r, lostRecoveryOpen: false, confirmSubmit: false });
          }}
        />
      );
    if (recovery)
      return (
        <Panel>
          {alert}
          <h3>Recover secure examination</h3>
          <p>
            Resume the existing attempt or retry the same creation request. Do not start a new
            attempt.
          </p>
          <Button
            disabled={loading}
            onClick={() =>
              this.run(async () => {
                if (this.record.variantId !== this.props.variant?.id)
                  throw Error('Saved mock variant unavailable; contact your teacher.');
                await this.fullscreen();
                if (this.record.attemptId) await this.sync();
                else await this.create();
              })
            }
          >
            Resume / retry
          </Button>
          {mockRecoveryEnabled && (
            <Button
              secondary
              disabled={loading}
              onClick={() => this.update({ lostRecoveryOpen: true })}
            >
              Lost access to original login?
            </Button>
          )}
        </Panel>
      );
    // Mock catalogue: only presentation changes. All exam security and start logic stay above.
    return (
      <div className="stack premiumMockCatalog mockCatalogV2">
        {alert}
        <section className="panel premiumMockIntro mockCatalogIntro">
          <div className="mockCatalogIntroHead">
            <span className="premiumGlyph">
              <Glyph name="lock" size={24} />
            </span>
            <div>
              <h3>Secure mock examinations</h3>
              <p>
                Practise under timed examination conditions, with saved answers and exam integrity
                rules.
              </p>
            </div>
          </div>
          <div className="mockCatalogFeatures">
            {[
              ['lock', 'Fullscreen required'],
              ['clock', 'Timed session'],
              ['quiz', 'Auto-save answers'],
              ['target', 'Integrity monitoring'],
            ].map(([icon, label]) => (
              <div key={label}>
                <Glyph name={icon} size={19} />
                <span>{label}</span>
              </div>
            ))}
          </div>
          <details className="mockCatalogDetails">
            <summary>Read examination policy</summary>
            <dl className="mockCatalogPolicy">
              <div>
                <dt>Fullscreen and focus</dt>
                <dd>
                  Stay in fullscreen and keep the exam in focus. Leaving either immediately locks
                  question controls. The warning limit and grace period are shown for each mock.
                </dd>
              </div>
              <div>
                <dt>Time limit</dt>
                <dd>
                  The deadline continues even if your internet connection is interrupted. The server
                  finalizes the attempt when time expires or the integrity limit is reached.
                </dd>
              </div>
              <div>
                <dt>Answer saving</dt>
                <dd>
                  Answers are saved after server confirmation. Reconnect to recover the existing
                  attempt rather than starting another one.
                </dd>
              </div>
              <div>
                <dt>Privacy and browser support</dt>
                <dd>
                  No camera, microphone or screen recording is used. Fullscreen and focus monitoring
                  cannot prevent all cheating. Network loss alone is not a violation. Use a
                  supported browser or ask your teacher about an approved accommodation.
                </dd>
              </div>
            </dl>
          </details>
        </section>

        <div className="premiumMockTools">
          <h3>Available Mock Exams</h3>
          <div className="actions">
            {mockRecoveryEnabled && (
              <Button
                secondary
                disabled={loading}
                onClick={() => this.update({ lostRecoveryOpen: true })}
              >
                Recover previous exam
              </Button>
            )}
            {error && variant && blueprints.length > 0 && (
              <Button secondary disabled={loading} onClick={this.load}>
                Refresh list
              </Button>
            )}
          </div>
        </div>
        {!variant && (
          <Panel>
            <p>No published syllabus is available for this exam yet.</p>
            <Button secondary disabled={loading} onClick={this.props.reloadCatalog}>
              Check availability
            </Button>
          </Panel>
        )}
        {variant && !blueprints.length && (
          <Panel>
            <p role="status">
              {loading
                ? 'Loading mock exams…'
                : error
                  ? 'Could not load mock exams.'
                  : 'No mock exams are available yet.'}
            </p>
            {!loading && (
              <Button secondary onClick={this.load}>
                {error ? 'Try again' : 'Check availability'}
              </Button>
            )}
          </Panel>
        )}

        {/* Exam settings, rules and quotas are taken from the published blueprint. */}
        {blueprints.map((b) => {
          const total = questionCount(b);
          const minutes = Math.floor(b.durationSeconds / 60);
          const seconds = b.durationSeconds % 60;
          const duration = `${minutes} min${seconds ? ` ${seconds} sec` : ''}`;
          const policy = b.integrityPolicy;
          const marks = b.scoringPolicy;
          return (
            <section className="panel premiumMockCard mockCatalogCard" key={b.id}>
              <div className="premiumMockTitle">
                <span className="premiumGlyph">
                  <Glyph name="quiz" size={26} />
                </span>
                <div>
                  <span className="tag">
                    {b.isFullLength ? 'Full-length examination' : 'Shortened development test'}
                  </span>
                  <h3>
                    {b.name === 'NSCT full mock (DEMO \u2014 proposed platform policy)'
                      ? 'NSCT Full Mock'
                      : b.name}
                  </h3>
                  <p className="mockCatalogSub">
                    {b.name === 'NSCT full mock (DEMO \u2014 proposed platform policy)'
                      ? 'Demo examination'
                      : 'Timed practice examination'}
                  </p>
                </div>
              </div>
              <div className="premiumMockMetrics">
                {[
                  ['quiz', 'Questions', total],
                  ['clock', 'Duration', duration],
                  [
                    'roadmap',
                    'Retake limit',
                    b.retakeLimit == null ? 'Not specified' : b.retakeLimit,
                  ],
                ].map(([icon, label, value]) => (
                  <div key={label} className="mockCatalogMetric">
                    <Glyph name={icon} size={22} />
                    <div>
                      <small>{label}</small>
                      <b>{value}</b>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mockCatalogRules">
                <div className="mockCatalogRule">
                  <span>
                    <Glyph name="target" size={18} /> Scoring
                  </span>
                  <p>
                    Correct: {marks?.correct ?? 'Not reported'} · Incorrect:{' '}
                    {marks?.incorrect ?? 'Not reported'} · Unanswered:{' '}
                    {marks?.unanswered ?? 'Not reported'}
                  </p>
                </div>
                <div className="mockCatalogRule">
                  <span>
                    <Glyph name="lock" size={18} /> Exam rules
                  </span>
                  <p>
                    Leaving fullscreen or focus locks controls immediately. A continuous absence
                    lasting {policy.graceSeconds} seconds is reported. The server ends the attempt
                    at {policy.violationLimit} counted violations. The timer continues during
                    disconnection; network loss alone is not a violation.
                  </p>
                </div>
              </div>
              <details className="mockCatalogDetails mockCatalogBreakdown">
                <summary>View subject breakdown</summary>
                <div className="mockQuotaHeader">
                  <span>Subject</span>
                  <span>Questions · Share</span>
                </div>
                <div className="mockQuotaList">
                  {b.sections.map((s, i) => {
                    const share = (100 * s.quota) / total;
                    return (
                      <div className="mockQuotaRow" key={`${s.subjectId}-${i}`}>
                        <div className="mockQuotaLabel">
                          <span>
                            {subjects.find((x) => x.id === s.subjectId)?.name || s.subjectId}
                          </span>
                          <strong>
                            {s.quota} · {Number(share.toFixed(1))}%
                          </strong>
                        </div>
                        <div className="mockQuotaTrack" aria-hidden="true">
                          <i style={{ width: `${share}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mockQuotaTotal">
                  <strong>Total</strong>
                  <strong>{total} questions · 100%</strong>
                </div>
                <small>
                  Distribution for this mock, not an official exam specification. Percentages may be
                  rounded.
                </small>
              </details>
              <div className="premiumMockActions">
                <label className="mockConsent">
                  <input
                    type="checkbox"
                    checked={consent}
                    disabled={loading}
                    onChange={(e) => this.update({ consent: e.target.checked })}
                  />{' '}
                  <span>I have read and agree to the mock exam rules.</span>
                </label>
                <Button disabled={!consent || loading} onClick={() => this.start(b)}>
                  {loading ? 'Please wait…' : 'Enter fullscreen & start →'}
                </Button>
              </div>
              <p className="mockCatalogDisclaimer">
                Practice results are for preparation only, not an official certification.
              </p>
            </section>
          );
        })}
      </div>
    );
  }
}
