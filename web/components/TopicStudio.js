'use client';
import React from 'react';
import { Glyph } from './Presentation.js';
import { topicStatus, topicAttempted } from '../lib/performance.js';

// Round only the displayed value; never change backend classifications.
export const percent = (n) => (!Number.isFinite(n) ? '\u2014' : `${Math.round(n * 10) / 10}%`);
const statusLabel = { ...topicStatus, insufficient: 'More answers needed' };
// Choose subject icons by name, not by the position in the syllabus.
function subjectIcon(name) {
  if (/network/i.test(name)) return 'network';
  if (/programming/i.test(name)) return 'code';
  if (/data structures/i.test(name)) return 'layers';
  if (/operating system/i.test(name)) return 'monitor';
  if (/software engineering/i.test(name)) return 'settings';
  if (/web development/i.test(name)) return 'globe';
  if (/machine learning|artificial intelligence/i.test(name)) return 'chart';
  if (/security/i.test(name)) return 'lock';
  if (/database/i.test(name)) return 'database';
  return 'target';
}
function SubjectIcon({ name }) {
  const paths = {
    network: (
      <>
        <rect x="9" y="2" width="6" height="5" rx="1" />
        <path d="M12 7v5M5 17v-5h14v5" />
        <rect x="2" y="17" width="6" height="5" rx="1" />
        <rect x="16" y="17" width="6" height="5" rx="1" />
      </>
    ),
    code: <path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16" />,
    monitor: (
      <>
        <rect x="3" y="3" width="18" height="14" rx="2" />
        <path d="M12 17v4M8 21h8" />
      </>
    ),
    settings: (
      <>
        <path
          d="m9 3 1-2h4l1 2 3 2 2 0 2 4-1 2v3l1 2-2 4-2 0-3 2-1 2h-4l-1-2-3-2H4l-2-4 1-2v-3L2 9l2-4h2Z"
          transform="translate(2 2) scale(.83)"
        />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </>
    ),
    database: (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0" />
      </>
    ),
  };
  return paths[name] ? (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  ) : (
    <Glyph name={name} />
  );
}

// All classifications come from the selected exam and assessment mode.
// Count backend assessment statuses without treating insufficient evidence as mastery.
export function summarizeTopics(topics) {
  return {
    weak: topics.filter((t) => t.status === 'weak').length,
    assessed: topics.filter((t) => t.distinctAnswered >= 3).length,
    onTrack: topics.filter((t) => t.status === 'not_weak').length,
    unassessed: topics.filter((t) => t.status === 'unassessed').length,
    insufficient: topics.filter((t) => t.status === 'insufficient').length,
    attempted: topics.filter(topicAttempted).length,
  };
}

// Keep the original syllabus order, and retain progress for any unmatched topics.
// Group returned topic analytics using the published subject list.
export function groupTopics(subjects, topics) {
  const groups = subjects
    .map((s) => ({
      id: s.id,
      name: s.name,
      icon: subjectIcon(s.name),
      topics: topics.filter((t) => s.topics.some((x) => x.id === t.topicId)),
    }))
    .filter((g) => g.topics.length);
  const known = new Set(groups.flatMap((g) => g.topics.map((t) => t.topicId)));
  const other = topics.filter((t) => !known.has(t.topicId));
  if (other.length)
    groups.push({ id: 'other', name: 'Other published topics', icon: 'book', topics: other });
  return groups.map((g) => {
    // A descriptive average of all topics with graded answers, not a mastery classification.
    const scores = g.topics
      .filter((t) => t.distinctAnswered > 0 && Number.isFinite(t.accuracy))
      .map((t) => t.accuracy);
    return {
      ...g,
      stats: summarizeTopics(g.topics),
      average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    };
  });
}

function Metric({ icon, label, value, detail, warning }) {
  return (
    <div className={'topicStudioMetric' + (warning ? ' topicStudioWarning' : '')}>
      <span className={'premiumGlyph' + (warning ? ' coral' : '')}>
        <Glyph name={icon} size={23} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

function PracticeButton({ subject, topic, onPractice, busy }) {
  if (!subject || !onPractice) return null;
  return (
    <button
      type="button"
      className="button secondary topicStudioPractice"
      disabled={busy}
      onClick={() => onPractice(subject, topic)}
    >
      Practice <Glyph name="arrow" size={15} />
    </button>
  );
}

function SubjectCard({ group: g, onPractice, busy, initiallyOpen }) {
  const [expanded, setExpanded] = React.useState(initiallyOpen);
  return (
    <details
      className="panel topicStudioSubject"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        <span className="premiumGlyph">
          <SubjectIcon name={g.icon} />
        </span>
        <div className="topicStudioSubjectName">
          <h4>{g.name}</h4>
          <small>
            {g.stats.attempted} of {g.topics.length} topics attempted
          </small>
        </div>
        <div className="topicStudioCoverage">
          <div>
            <strong>{percent(g.average)}</strong>
            <small>{g.average == null ? 'No verified answers' : 'Verified average accuracy'}</small>
          </div>
          {g.average != null && (
            <span
              className="topicStudioTrack"
              role="meter"
              aria-label="Average topic accuracy"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={g.average}
            >
              <i style={{ width: `${g.average}%` }} />
            </span>
          )}
        </div>
        <span
          className={
            'topicStudioStatus ' +
            (g.stats.weak ? 'weak' : g.stats.assessed ? 'not_weak' : 'unassessed')
          }
        >
          {g.stats.weak
            ? `${g.stats.weak} ${g.stats.weak === 1 ? 'needs' : 'need'} revision`
            : 'No topics flagged'}
        </span>
        <Glyph name="chevron" size={18} />
      </summary>
      <div className="topicStudioRows">
        <div className="topicStudioRow topicStudioRowHead" aria-hidden="true">
          <span>Topic</span>
          <span>Accuracy</span>
          <span>Status</span>
          <span>Action</span>
        </div>
        {g.topics.map((t) => (
          <div className="topicStudioRow" key={t.topicId}>
            <div className="topicStudioTopicName">
              <b>{t.topicName}</b>
              <small>
                {t.distinctAnswered} verified {t.distinctAnswered === 1 ? 'answer' : 'answers'}
                {t.provisional?.distinctAnswered > 0 && (
                  <> · {t.provisional.distinctAnswered} provisional</>
                )}
              </small>
            </div>
            <div className="topicStudioAccuracy">
              <b>{percent(t.accuracy)}</b>
              {t.provisional?.distinctAnswered > 0 && (
                <small>Provisional: {percent(t.provisional.accuracy)}</small>
              )}
              {t.accuracy != null && (
                <span className={'topicStudioTrack ' + t.status}>
                  <i style={{ width: `${t.accuracy}%` }} />
                </span>
              )}
            </div>
            <span className={'topicStudioStatus ' + t.status}>{t.status === 'unassessed' && t.provisional?.distinctAnswered > 0
                ? 'Attempted · unverified'
                : statusLabel[t.status]}</span>
            <PracticeButton
              subject={g.id === 'other' ? null : g.id}
              topic={t.topicId}
              onPractice={onPractice}
              busy={busy}
            />
          </div>
        ))}
      </div>
    </details>
  );
}

// Both popovers use native disclosure controls and close on outside clicks or Escape.
function Disclosure({ className, label, children }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const outside = (e) => {
      if (ref.current?.open && !ref.current.contains(e.target)) ref.current.open = false;
    };
    const escape = (e) => {
      if (e.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <details className={className} ref={ref}>
      <summary>{label}</summary>
      {children((event) => {
        const disclosure = event.currentTarget.closest('details');
        if (disclosure) {
          disclosure.open = false;
          disclosure.querySelector('summary')?.focus();
        }
      })}
    </details>
  );
}

const sortOptions = [
  ['revision', 'Revision priority', '\u21C5'],
  ['low', 'Lowest accuracy', '\u2193'],
  ['high', 'Highest accuracy', '\u2191'],
  ['syllabus', 'Syllabus order', '\u2637'],
];

// Missing accuracy is not zero; keep unattempted subjects last for accuracy sorts.
// Sort subject groups for revision without modifying the original assessment data.
export function sortSubjects(groups, sort) {
  const ordered = [...groups];
  if (sort === 'revision') return ordered.sort((a, b) => b.stats.weak - a.stats.weak);
  if (sort === 'low' || sort === 'high')
    return ordered.sort((a, b) => {
      if (a.average == null) return b.average == null ? 0 : 1;
      if (b.average == null) return -1;
      return sort === 'low' ? a.average - b.average : b.average - a.average;
    });
  return ordered;
}

function SortControl({ sort, onSort }) {
  return (
    <div className="topicStudioSortWrap">
      <small>Sort by</small>
      <Disclosure
        className="topicStudioSort"
        label={
          <>
            <span className="topicStudioSortIcon" aria-hidden="true">
              {'\u21C5'}
            </span>
            <span>{sortOptions.find((o) => o[0] === sort)?.[1]}</span>
            <Glyph name="chevron" size={16} />
          </>
        }
      >
        {(close) => (
          <div
            className="topicStudioPopover topicStudioSortMenu"
            role="group"
            aria-label="Sort subjects"
          >
            {sortOptions.map(([value, label, icon]) => (
              <button
                type="button"
                key={value}
                aria-pressed={sort === value}
                onClick={(event) => {
                  onSort(value);
                  close(event);
                }}
              >
                <span aria-hidden="true">{icon}</span>
                <span>{label}</span>
                {sort === value && <span aria-hidden="true">{'\u2713'}</span>}
              </button>
            ))}
          </div>
        )}
      </Disclosure>
    </div>
  );
}

function AssessmentHelp() {
  return (
    <Disclosure
      className="topicStudioHelp"
      label={
        <>
          <span aria-hidden="true">{'\u24D8'}</span> How it works <Glyph name="chevron" size={15} />
        </>
      }
    >
      {(close) => (
        <div className="topicStudioPopover topicStudioHelpBody">
          <div className="topicStudioHelpTitle">
            <b>How topics are assessed</b>
            <button type="button" aria-label="Close explanation" onClick={close}>
              {'\u00D7'}
            </button>
          </div>
          <p>At least 3 distinct verified graded answers are required for classification.</p>
          <p>Provisional answers count towards activity, but provisional accuracy is not verified proficiency.</p>
          <p>
            <b className="topicStudioHelpWeak">Needs revision:</b> accuracy below 60%.
          </p>
          <p>
            <b className="topicStudioHelpGood">On track:</b> accuracy of 60% or higher.
          </p>
          <p>
            <b>More answers needed:</b> 1 or 2 distinct graded answers.
          </p>
          <p>
            <b>Not assessed:</b> no verified graded answers yet.
          </p>
          <p>
            Accuracy uses the latest eligible graded answer per distinct question. Subject averages
            include early results.
          </p>
        </div>
      )}
    </Disclosure>
  );
}

// Topic performance view: present evidence status and offer scoped revision practice.
export default function TopicStudio({
  progress,
  error,
  busy,
  mode,
  onMode,
  onRefresh,
  subjects = [],
  onPractice,
}) {
  const [sort, setSort] = React.useState('revision');
  const [showAll, setShowAll] = React.useState(false);
  const topics = progress?.topics || [];
  const stats = summarizeTopics(topics);
  const groups = groupTopics(subjects, topics);
  const weak = topics
    .filter((t) => t.status === 'weak')
    .sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
  const ordered = sortSubjects(groups, sort);
  return (
    <div className="topicStudio stack">
      <section className="panel topicStudioOverview">
        <div className="topicStudioHead">
          <div className="topicStudioModes" role="group" aria-label="Assessment mode">
            {['practice', 'mock', 'all'].map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                aria-pressed={mode === m}
                onClick={() => {
                  setShowAll(false);
                  onMode(m);
                }}
              >
                {m === 'all' ? 'Combined' : m === 'mock' ? 'Mock Exams' : 'Practice'}
              </button>
            ))}
          </div>
          <div className="topicStudioTools">
            <AssessmentHelp />
            {(error || !progress) && (
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={onRefresh}
              >
                {error ? 'Try again' : 'Load performance'}
              </button>
            )}
          </div>
        </div>
        {error ? (
          <p className="perfError" role="alert">
            {error}
          </p>
        ) : !progress ? (
          <p className="note" role="status">
            {busy ? 'Loading topic performance...' : 'Topic performance has not been loaded.'}
          </p>
        ) : (
          <>
            <div className="topicStudioMetrics">
              <Metric
                icon="target"
                label="Needs revision"
                value={stats.weak}
                detail="Topics to focus on"
                warning={true}
              />
              <Metric
                icon="layers"
                label="Verified assessed topics"
                value={stats.assessed}
                detail="3+ verified distinct answers"
              />
              <Metric
                icon="chart"
                label="On track"
                value={stats.onTrack}
                detail="Meeting the accuracy target"
              />
              <Metric
                icon="book"
                label="Not assessed"
                value={stats.unassessed}
                detail="No verified graded answers"
              />
            </div>
            {stats.insufficient > 0 && (
              <p className="topicStudioHint">
                {stats.insufficient} {stats.insufficient === 1 ? 'topic needs' : 'topics need'} more
                answers for assessment.
              </p>
            )}
          </>
        )}
      </section>
      {progress && !error && (
        <>
          <section className="panel topicStudioRevision">
            <div className="topicStudioHead">
              <div className="topicStudioHeading">
                <span className="premiumGlyph coral">
                  <Glyph name="target" />
                </span>
                <div>
                  <h3>Recommended revision</h3>
                </div>
              </div>
              {weak.length > 3 && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setShowAll((v) => !v)}
                  aria-expanded={showAll}
                >
                  {showAll ? 'Show less' : `View all (${weak.length})`}
                </button>
              )}
            </div>
            {weak.length ? (
              weak.slice(0, showAll ? weak.length : 3).map((t) => {
                const s = subjects.find((x) => x.topics.some((y) => y.id === t.topicId));
                return (
                  <div className="topicStudioRevisionRow" key={t.topicId}>
                    <div>
                      <b>{t.topicName}</b>
                      <small>{s?.name || 'Other published topics'}</small>
                    </div>
                    <span className="topicStudioStatus weak">{percent(t.accuracy)} accuracy</span>
                    <PracticeButton
                      subject={s?.id}
                      topic={t.topicId}
                      onPractice={onPractice}
                      busy={busy}
                    />
                  </div>
                );
              })
            ) : (
              <p className="topicStudioHint">
                {stats.assessed
                  ? 'No topics currently flagged for revision.'
                  : 'Complete more practice questions to identify topics that need revision.'}
              </p>
            )}
          </section>
          <div className="topicStudioHead topicStudioSubjectsHead">
            <h3>Subject performance</h3>
            <SortControl sort={sort} onSort={setSort} />
          </div>
          <div className="topicStudioSubjects">
            {ordered.map((g, i) => (
              <SubjectCard
                key={`${mode}:${g.id}`}
                group={g}
                initiallyOpen={i === 0}
                busy={busy}
                onPractice={onPractice}
              />
            ))}
            {!ordered.length && <p className="note">No topic performance is available yet.</p>}
          </div>
        </>
      )}
    </div>
  );
}
