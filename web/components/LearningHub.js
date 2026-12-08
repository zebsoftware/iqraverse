'use client';
import React from 'react';
import { Glyph } from './Presentation.js';
import { learningTopics, lessonSummaries, lessonDetail, learningError } from '../lib/learning.js';

// Learning reader: choose syllabus topics and request published lessons through supplied handlers.
export default function LearningHub({
  variant,
  subjects,
  busy,
  loadLessons,
  loadLesson,
  reload,
  practiceTopic,
  initialTopic = null,
}) {
  const [search, setSearch] = React.useState('');
  const [subject, setSubject] = React.useState(initialTopic?.subjectId || subjects[0]?.id || 'all');
  const [chapter, setChapter] = React.useState('all');
  const [selected, setSelected] = React.useState(initialTopic?.topicId || null);
  const [lessons, setLessons] = React.useState(initialTopic?.lessons ?? null);
  const [detail, setDetail] = React.useState(initialTopic?.detail ?? null);
  const [blocked, setBlocked] = React.useState(Boolean(initialTopic?.blocked));
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(initialTopic?.error || '');
  const [focus, setFocus] = React.useState(false);
  const [studyTab, setStudyTab] = React.useState('lesson');

  const focusButton = React.useRef(null);
  const sequence = React.useRef(0);
  const reader = React.useRef(null);
  React.useEffect(
    () => () => {
      sequence.current++;
    },
    []
  );
  const allTopics = learningTopics(subjects);
  const subjectTopics = allTopics.filter((t) => subject === 'all' || t.subjectId === subject);
  const chapters = [...new Set(subjectTopics.map((t) => t.chapterName).filter(Boolean))];
  const topics = learningTopics(subjects, search).filter(
    (t) =>
      (subject === 'all' || t.subjectId === subject) &&
      (chapter === 'all' || t.chapterName === chapter)
  );
  const current = topics.find((t) => t.id === selected);
  const topicIndex = topics.findIndex((t) => t.id === selected);
  const groups = topics.reduce((map, t) => {
    if (!map.has(t.subjectId)) map.set(t.subjectId, { name: t.subjectName, topics: [] });
    map.get(t.subjectId).topics.push(t);
    return map;
  }, new Map());
  const waiting = busy || loading;
  const inFocus = focus && Boolean(current) && !blocked;
  React.useEffect(() => {
    if (!inFocus) return;
    function escape(e) {
      if (e.key === 'Escape') {
        setFocus(false);
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [inFocus]);
  function toggleFocus() {
    setFocus(!inFocus);
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      focusButton.current?.focus({ preventScroll: true });
    });
  }
  function change() {
    setStudyTab('lesson');
    setFocus(false);
    sequence.current++;
    setSelected(null);
    setLessons(null);
    setDetail(null);
    setBlocked(false);
    setError('');
    setLoading(false);
  }
  function failed(e) {
    setDetail(null);
    if (e?.status === 409 && e.code === 'ACTIVE_SECURE_MOCK') {
      setBlocked(true);
      setLessons(null);
    }
    setError(learningError(e));
  }
  async function read(summary) {
    if (waiting || blocked) return;
    const id = ++sequence.current;
    setDetail(null);
    setError('');
    setLoading(true);
    try {
      const data = lessonDetail(await loadLesson(summary.id), summary);
      if (id === sequence.current) setDetail(data);
    } catch (e) {
      if (id === sequence.current) failed(e);
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }
  async function open(t, scroll = false) {
    if (!t || waiting || blocked) return;
    const id = ++sequence.current;
    setStudyTab('lesson');
    setSelected(t.id);
    setLessons(null);
    setDetail(null);
    setError('');
    setLoading(true);
    if (scroll) reader.current?.scrollIntoView({ block: 'start' });
    try {
      const data = lessonSummaries(await loadLessons(t.id), t.id);
      if (id !== sequence.current) return;
      setLessons(data);
      if (data.length) {
        const lesson = lessonDetail(await loadLesson(data[0].id), data[0]);
        if (id === sequence.current) setDetail(lesson);
      }
    } catch (e) {
      if (id === sequence.current) failed(e);
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }
  if (!variant)
    return (
      <section className="panel stack">
        <h3>Study materials are not available yet</h3>
        <p>The syllabus is not available for this examination.</p>
        <button type="button" className="button secondary" disabled={busy} onClick={reload}>
          Try again
        </button>
      </section>
    );
  return (
    <div
      className={
        'learningStudyWorkspace studyFocus studyReaderV2' + (inFocus ? ' readingFocusMode' : '')
      }
    >
      <div className="studyReaderToolbar">
        <button
          ref={focusButton}
          type="button"
          className="button secondary studyFocusToggle"
          aria-pressed={inFocus}
          disabled={!current || blocked}
          onClick={toggleFocus}
        >
          {inFocus ? (
            <Glyph name="arrow" size={18} />
          ) : (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
            </svg>
          )}
          {inFocus ? 'Back to topics' : 'Focus mode'}
        </button>
      </div>
      {!allTopics.length && (
        <section className="panel">
          <p>No syllabus topics are available yet.</p>
          <button
            type="button"
            className="button secondary"
            disabled={waiting}
            onClick={() => {
              change();
              reload();
            }}
          >
            Try again
          </button>
        </section>
      )}
      <div className="learningStudyGrid">
        <section className="panel learningTopicPanel" aria-label="Study navigation">
          <div className="studyNavigatorFields">
            <label className="field">
              <span>Subject</span>
              <select
                disabled={waiting}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setChapter('all');
                  change();
                }}
              >
                <option value="all">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {chapters.length > 1 && (
              <label className="field">
                <span>Chapter</span>
                <select
                  disabled={waiting}
                  value={chapter}
                  onChange={(e) => {
                    setChapter(e.target.value);
                    change();
                  }}
                >
                  <option value="all">All chapters</option>
                  {chapters.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>Search topics</span>
              <input
                type="search"
                disabled={waiting}
                value={search}
                placeholder="Find a topic..."
                onChange={(e) => {
                  setSearch(e.target.value);
                  change();
                }}
              />
            </label>
          </div>
          <div className="between studyTopicsHeading">
            <h3>
              <Glyph name="book" size={20} /> Syllabus topics
            </h3>
            <small>{topics.length}</small>
          </div>
          <label className="field studyMobileTopics">
            <span>Choose a topic</span>
            <select
              disabled={waiting || blocked}
              value={current?.id || ''}
              onChange={(e) => open(topics.find((t) => t.id === e.target.value))}
            >
              <option value="">Select a topic</option>
              {[...groups].map(([id, g]) => (
                <optgroup key={id} label={g.name}>
                  {g.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div
            className={
              'learningTopics studyDesktopTopics' + (subject === 'all' ? ' studyAllSubjects' : '')
            }
            aria-label="Study topics"
          >
            {[...groups].map(([id, g]) => (
              <div className="learningTopicGroup" key={id}>
                {subject === 'all' && <h4>{g.name}</h4>}
                {g.topics.map((t) => (
                  <button
                    type="button"
                    className={'listButton ' + (selected === t.id ? 'active' : '')}
                    key={t.id}
                    aria-pressed={selected === t.id}
                    disabled={waiting || blocked}
                    onClick={() => open(t)}
                  >
                    <Glyph name="book" size={17} />
                    <span className="studyTopicName">
                      <span className="studyTopicNumber">
                        {String(
                          1 +
                            (subjects
                              .find((s) => s.id === t.subjectId)
                              ?.topics.findIndex((x) => x.id === t.id) ?? 0)
                        ).padStart(2, '0')}
                        .{' '}
                      </span>
                      {t.name}
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          {!topics.length && (
            <p className="studyMuted">No matching topics. Try changing the filters.</p>
          )}
        </section>
        <section className="panel learningReader" ref={reader} aria-busy={loading}>
          {current ? (
            <>
              <div className="learningReaderHead">
                <div className="studyBreadcrumb">
                  <span>{current.subjectName}</span>
                  <span aria-hidden="true">›</span>
                  <b>{current.name}</b>
                </div>
                <div className="studyReaderTitle">
                  <span className="premiumGlyph">
                    <Glyph name="book" size={27} />
                  </span>
                  <div>
                    <h2>{current.name}</h2>
                    <small>{current.subjectName}</small>
                  </div>
                  <button
                    type="button"
                    className="studyBookmark"
                    disabled
                    aria-label="Bookmark — coming soon"
                    title="Bookmarks coming soon"
                  >
                    <svg
                      width="21"
                      height="21"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M6 4h12v17l-6-4-6 4z" />
                    </svg>
                    <span>Coming soon</span>
                  </button>
                </div>
                <div className="studyTabs" role="group" aria-label="Study sections">
                  {[
                    ['lesson', 'Lesson', 'book'],
                    ['notes', 'Notes', 'quiz'],
                    ['resources', 'Resources', 'layers'],
                  ].map(([key, label, icon]) => (
                    <button
                      key={key}
                      type="button"
                      className={'studyTab ' + (studyTab === key ? 'active' : '')}
                      aria-pressed={studyTab === key}
                      disabled={blocked || waiting}
                      onClick={() => setStudyTab(key)}
                    >
                      <Glyph name={icon} size={18} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
              {loading && <p role="status">Loading study material…</p>}
              {error && (
                <div className="studyError" role="alert">
                  <p>{error}</p>
                  {!blocked && (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={waiting}
                      onClick={() => open(current)}
                    >
                      Try again
                    </button>
                  )}
                </div>
              )}
              {!blocked && studyTab === 'lesson' && (
                <div className="studyTabContent" aria-label="Lesson">
                  {lessons !== null && (
                    <p className="learningLessonCount">
                      {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'} available
                    </p>
                  )}
                  {!loading && !error && lessons?.length === 0 && (
                    <div className="studyEmpty">
                      <span className="premiumGlyph">
                        <Glyph name="book" size={28} />
                      </span>
                      <h3>Lessons are coming soon</h3>
                      <p>
                        Study material for this topic is not available yet. You can try topic
                        practice if questions are available.
                      </p>
                    </div>
                  )}
                  {lessons?.length > 1 && !blocked && (
                    <label className="field studyLessonPicker">
                      <span>Choose a lesson</span>
                      <select
                        disabled={waiting}
                        value={detail?.id || ''}
                        onChange={(e) => {
                          const l = lessons.find((x) => x.id === e.target.value);
                          if (l) read(l);
                        }}
                      >
                        <option value="">Select a lesson</option>
                        {lessons.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!loading && !error && lessons?.length > 0 && !detail && (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={waiting || blocked}
                      onClick={() => read(lessons[0])}
                    >
                      Read lesson
                    </button>
                  )}
                  {detail && !blocked && (
                    <article className="learningLesson studyArticle">
                      <h3>{detail.title}</h3>
                      {detail.summary && <p className="studyLessonSummary">{detail.summary}</p>}
                      <div className="learningBody">{detail.bodyText}</div>
                      <div className="learningAttribution">
                        <Glyph name="book" size={20} />
                        <div>
                          <strong>Source</strong>
                          <small>{detail.sourceTitle}</small>
                        </div>
                      </div>
                    </article>
                  )}
                </div>
              )}
              {!blocked && studyTab === 'notes' && (
                <section className="studyTabContent studyPending" aria-label="Personal notes">
                  <span className="premiumGlyph">
                    <Glyph name="quiz" size={25} />
                  </span>
                  <h3>Personal notes</h3>
                  <p>
                    Coming soon. You will be able to save private notes for this topic and access
                    them on your devices.
                  </p>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setStudyTab('lesson')}
                  >
                    Back to lesson
                  </button>
                </section>
              )}
              {!blocked && studyTab === 'resources' && (
                <section className="studyTabContent" aria-label="Study resources">
                  <div className="studyPending">
                    <span className="premiumGlyph">
                      <Glyph name="layers" size={25} />
                    </span>
                    <h3>Study resources</h3>
                    <p>Books, PDFs and additional references will appear here when available.</p>
                  </div>
                  {detail?.sourceTitle && (
                    <div className="learningAttribution">
                      <Glyph name="book" size={20} />
                      <div>
                        <strong>Current lesson source</strong>
                        <small>{detail.sourceTitle}</small>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    className="button secondary studyBackLesson"
                    onClick={() => setStudyTab('lesson')}
                  >
                    Back to lesson
                  </button>
                </section>
              )}
              <div className="learningTopicNavigation">
                <button
                  type="button"
                  className="button secondary"
                  disabled={waiting || blocked || topicIndex <= 0}
                  onClick={() => open(topics[topicIndex - 1], true)}
                >
                  ← Previous topic
                </button>
                <button
                  type="button"
                  className="button studyPractice"
                  disabled={waiting || blocked}
                  onClick={() => practiceTopic(current.subjectId, current.id)}
                >
                  <Glyph name="target" size={18} /> Practice this topic
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={waiting || blocked || topicIndex < 0 || topicIndex >= topics.length - 1}
                  onClick={() => open(topics[topicIndex + 1], true)}
                >
                  Next topic →
                </button>
              </div>
            </>
          ) : (
            <div className="learningReaderEmpty">
              <span className="premiumGlyph">
                <Glyph name="book" size={28} />
              </span>
              <h2>Choose a topic to start studying</h2>
              <p>
                Find a topic using the subject selector or search. Available study materials will
                appear here.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
