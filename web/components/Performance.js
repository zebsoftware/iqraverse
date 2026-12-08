'use client';
import React from 'react';
import TopicStudio from './TopicStudio.js';
import HistoryStudio from './HistoryStudio.js';
import { optionLabel } from '../lib/live.js';
import {
  scorePercent,
  scoreLabel,
  recentStats,
  reviewCounts,
  topicStatus,
  completionLabel,
} from '../lib/performance.js';
const Button = ({ children, secondary = true, ...p }) => (
  <button type="button" className={'button' + (secondary ? ' secondary' : '')} {...p}>
    {children}
  </button>
);
const Card = ({ children, className = '' }) => (
  <section className={'panel perfCard ' + className}>{children}</section>
);
const pct = (n) => (n === null ? '—' : `${n}%`);
const date = (v) =>
  Number.isFinite(Date.parse(v))
    ? new Date(v).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'Date unavailable';
const modeName = (m) =>
  m === 'mock'
    ? 'Mock examination'
    : m === 'practice'
      ? 'Customized practice'
      : 'Course assessment';
function Stat({ label, value, detail }) {
  return (
    <div className="perfStat">
      <small>{label}</small>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
function Mode({ mode, onMode, busy, all = false }) {
  return (
    <div className="perfModes" aria-label="Assessment mode">
      {(all ? ['practice', 'mock', 'all'] : ['practice', 'mock']).map((m) => (
        <button
          type="button"
          key={m}
          disabled={busy}
          aria-pressed={mode === m}
          onClick={() => onMode(m)}
        >
          {m === 'all' ? 'Combined' : m === 'mock' ? 'Mock exams' : 'Practice'}
        </button>
      ))}
    </div>
  );
}
function Trend({ records }) {
  const { trend } = recentStats(records);
  if (!trend.length) return <p className="note">Complete an assessment to see your score trend.</p>;
  return (
    <div className="perfTrend" aria-label="Recent scores">
      {trend.map((r) => (
        <div className="perfTrendItem" key={r.attemptId}>
          <strong>{scoreLabel(r)}</strong>
          <div className="perfTrendTrack">
            <i style={{ height: `${scorePercent(r)}%` }} />
          </div>
          <small>{date(r.submittedAt)}</small>
        </div>
      ))}
    </div>
  );
}
function LegacyHistoryPanel({
  records,
  loaded,
  error,
  busy,
  mode,
  onMode,
  onRefresh,
  onMore,
  cursor,
  onOpen,
  compact = false,
}) {
  const s = recentStats(records);
  return (
    <div className="stack perf">
      <Card>
        <div className="perfHead">
          <div>
            <h3>{compact ? 'Recent performance' : 'Assessment history'}</h3>
            <p>Results from your selected syllabus edition.</p>
          </div>
          <Button disabled={busy} onClick={onRefresh}>
            Refresh
          </Button>
        </div>
        <Mode mode={mode} busy={busy} onMode={onMode} />
        {error ? (
          <p role="alert" className="perfError">
            {error}
          </p>
        ) : !loaded ? (
          <p className="note">{busy ? 'Loading results…' : 'Results have not been loaded.'}</p>
        ) : (
          <>
            <div className="perfStats">
              <Stat label="Loaded attempts" value={s.count} detail="Current result page(s)" />
              <Stat label="Average score" value={pct(s.average)} detail="Loaded scored attempts" />
              <Stat label="Best score" value={pct(s.best)} detail="Loaded scored attempts" />
            </div>
            <h4>Recent score trend</h4>
            <Trend records={records} />
            {cursor && (
              <p className="note">
                More results are available. These statistics cover loaded attempts only.
              </p>
            )}
          </>
        )}
      </Card>
      {!compact && loaded && !error && (
        <Card>
          <h3>Completed assessments</h3>
          {records.length ? (
            records.map((r) => (
              <button
                type="button"
                key={r.attemptId}
                disabled={busy}
                className="perfHistoryRow"
                onClick={() => onOpen(r.attemptId)}
              >
                <div>
                  <b>{modeName(r.mode)}</b>
                  <small>
                    {date(r.submittedAt)} · {completionLabel(r.completionReason)}
                  </small>
                </div>
                <div>
                  <b>{scoreLabel(r)}</b>
                  <small>
                    {r.earnedMarks}/{r.availableMarks} marks · View review →
                  </small>
                </div>
              </button>
            ))
          ) : (
            <p className="note">No completed assessments in this mode yet.</p>
          )}
          {cursor && (
            <Button disabled={busy} onClick={onMore}>
              Load more results
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
function LegacyTopicPanel({
  progress,
  error,
  busy,
  mode,
  onMode,
  onRefresh,
  subjects,
  onPractice,
  compact = false,
}) {
  const topics = progress?.topics || [],
    weak = topics.filter((t) => t.status === 'weak'),
    groups = subjects
      .map((s) => ({
        name: s.name,
        id: s.id,
        topics: topics.filter((t) => s.topics.some((x) => x.id === t.topicId)),
      }))
      .filter((s) => s.topics.length);
  const known = new Set(groups.flatMap((s) => s.topics.map((t) => t.topicId)));
  const other = topics.filter((t) => !known.has(t.topicId));
  if (other.length) groups.push({ name: 'Other published topics', id: 'other', topics: other });
  return (
    <div className="stack perf">
      <Card>
        <div className="perfHead">
          <div>
            <h3>{compact ? 'Learning priorities' : 'Topic performance'}</h3>
            <p>Latest graded answers per distinct question, from the server.</p>
          </div>
          <Button disabled={busy} onClick={onRefresh}>
            Refresh
          </Button>
        </div>
        <Mode mode={mode} busy={busy} onMode={onMode} all />
        {error ? (
          <p className="perfError" role="alert">
            {error}
          </p>
        ) : !progress ? (
          <p className="note">
            {busy ? 'Loading topic performance…' : 'Topic performance has not been loaded.'}
          </p>
        ) : (
          <>
            <div className="perfStats">
              <Stat
                label="Needs revision"
                value={weak.length}
                detail="Server weak classification"
              />
              <Stat
                label="Assessed topics"
                value={topics.filter((t) => t.distinctAnswered >= 3).length}
                detail="At least 3 distinct answers"
              />
              <Stat
                label="Not assessed"
                value={topics.filter((t) => t.status === 'unassessed').length}
                detail="No graded answers"
              />
            </div>
            <div className="perfRevisionTitle">
              <span aria-hidden="true">↗</span>
              <div>
                <h4>Recommended revision</h4>
                <small>Priorities based on your graded answers</small>
              </div>
            </div>
            {weak.length ? (
              weak.slice(0, 5).map((t) => {
                const subject = subjects.find((s) => s.topics.some((x) => x.id === t.topicId));
                return (
                  <div className="perfTopic" key={t.topicId}>
                    <div>
                      <b>{t.topicName}</b>
                      <small>
                        {pct(t.accuracy)} accuracy · {t.distinctAnswered} distinct answers
                      </small>
                    </div>
                    {subject && onPractice && (
                      <Button disabled={busy} onClick={() => onPractice(subject.id, t.topicId)}>
                        Practice topic
                      </Button>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="note">
                {topics.some((t) => t.distinctAnswered >= 3)
                  ? 'No weak topics identified in the current results.'
                  : 'More graded answers are needed to identify weak topics.'}
              </p>
            )}
          </>
        )}
      </Card>
      {!compact &&
        progress &&
        !error &&
        groups.map((g) => (
          <details className="panel perfSubject" key={g.id}>
            <summary>
              <div>
                <h3>{g.name}</h3>
                <small>
                  {g.topics.filter((t) => t.distinctAnswered > 0).length} of {g.topics.length}{' '}
                  topics with graded answers
                </small>
              </div>
              <span className="tag">
                {g.topics.filter((t) => t.status === 'weak').length} need revision
              </span>
            </summary>
            <div className="perfSubjectRows">
              {g.topics.map((t) => (
                <div className="perfTopic perfTopicNew" key={t.topicId}>
                  <div>
                    <b>{t.topicName}</b>
                    <small>{t.distinctAnswered} distinct answers</small>
                  </div>
                  <div className="perfTopicMeter">
                    <strong>{pct(t.accuracy)}</strong>
                    {t.accuracy !== null && (
                      <div className={'perfTrack ' + (t.status === 'weak' ? 'weak' : '')}>
                        <i style={{ width: `${t.accuracy}%` }} />
                      </div>
                    )}
                  </div>
                  <span className={'perfTopicBadge ' + t.status}>{topicStatus[t.status]}</span>
                </div>
              ))}
            </div>
          </details>
        ))}
    </div>
  );
}
// Assessment results: presentation only. Grading and answer disclosure remain server-controlled.
// Display the server result and review available answers and explanations.
export function AssessmentReport({ result: r, items = [], actions, code }) {
  const [filter, setFilter] = React.useState('all');
  const [reviewIndex, setReviewIndex] = React.useState(0);
  const counts = reviewCounts(r);
  const percent = scorePercent(r);
  const review = Array.isArray(r.review) ? r.review : [];
  const itemMap = new Map(items.map((item) => [item.id, item]));

  // Retain the original question number even when filtering incorrect answers.
  const matching = review
    .map((entry, index) => ({ entry, number: index + 1 }))
    .filter(({ entry }) => filter === 'all' || entry.gradingStatus === filter);
  const currentIndex = Math.min(reviewIndex, Math.max(0, matching.length - 1));
  const current = matching[currentIndex];
  const item = current && itemMap.get(current.entry.itemId);
  const pageStart = Math.floor(currentIndex / 20) * 20;
  const filters = [
    ['all', 'All', review.length],
    ['correct', 'Correct', counts.correct],
    ['incorrect', 'Incorrect', counts.incorrect],
    ['unanswered', 'Unanswered', counts.unanswered],
  ];
  if (counts.pending_review > 0)
    filters.push(['pending_review', 'Pending review', counts.pending_review]);
  const metrics = [
    ['Marks', `${r.earnedMarks ?? '—'}/${r.availableMarks ?? '—'}`, 'marks', '▤'],
    ['Correct', review.length ? counts.correct : '—', 'correct', '✓'],
    ['Incorrect', review.length ? counts.incorrect : '—', 'incorrect', '×'],
    ['Unanswered', review.length ? counts.unanswered : '—', 'unanswered', '–'],
  ];
  const statusLabels = {
    correct: 'Correct',
    incorrect: 'Incorrect',
    unanswered: 'Unanswered',
    pending_review: 'Pending review',
  };
  const title =
    r.mode === 'practice'
      ? 'Practice results'
      : r.mode === 'mock'
        ? 'Mock examination results'
        : 'Assessment results';

  function changeFilter(value) {
    setFilter(value);
    setReviewIndex(0);
  }

  return (
    <div className="stack perf assessmentReport resultStudio">
      {/* Score overview and authoritative result metadata */}
      <Card className="perfResult resultStudioOverview">
        <div className="perfHead resultStudioHeader">
          <div className="resultStudioTitle">
            <span className="tag">
              {code ? `${code} · ` : ''}
              {r.mode === 'practice' ? 'Practice' : modeName(r.mode)}
            </span>
            <h2>{title}</h2>
            <p>
              {date(r.submittedAt)} · {completionLabel(r.completionReason)}
            </p>
            {percent !== null && (
              <p className="resultStudioLead">
                You scored{' '}
                <strong>
                  {r.earnedMarks} out of {r.availableMarks} ({percent}%).
                </strong>{' '}
                Review your answers to guide your next practice session.
              </p>
            )}
          </div>
          <div
            className="perfRing"
            style={{ '--score': `${percent ?? 0}%` }}
            aria-label={percent === null ? 'Score unavailable' : `Score ${percent}%`}
          >
            <strong>{pct(percent)}</strong>
          </div>
        </div>
        <div className="perfStats resultStudioMetrics">
          {metrics.map(([label, value, tone, symbol]) => (
            <div className={`perfStat resultStudioMetric ${tone}`} key={tone}>
              <span className="resultStudioMetricIcon" aria-hidden="true">
                {symbol}
              </span>
              <div>
                <strong>{value}</strong>
                <small>{label}</small>
              </div>
            </div>
          ))}
        </div>
        {counts.pending_review > 0 && <p>Pending review: {counts.pending_review}</p>}
        {r.mode === 'mock' && r.integrity && (
          <p>
            Screen-away reports: {r.integrity.countedViolations ?? 'Not reported'}.{' '}
            {r.integrity.flagged ? 'Integrity threshold reached; not proof of cheating.' : ''}
          </p>
        )}
        <p className="note">Independent preparation results, not an official certification.</p>
      </Card>
      {actions && <div className="perfReportActions">{actions}</div>}

      {/* Review filters and accessible question navigation */}
      <Card className="perfAnswerReview resultStudioReview">
        <div className="resultStudioReviewTitle">
          <h3>Answer review</h3>
          <p>Compare your answers with the correct answers and explanations where available.</p>
        </div>
        {review.length > 0 && (
          <div className="resultStudioFilters" role="group" aria-label="Filter reviewed answers">
            {filters.map(([value, label, count]) => (
              <button
                type="button"
                key={value}
                className={`resultStudioFilter ${value}`}
                aria-pressed={filter === value}
                onClick={() => changeFilter(value)}
              >
                {label} ({count})
              </button>
            ))}
          </div>
        )}
        {current && (
          <>
            <div
              className="resultStudioNavigator"
              role="group"
              aria-label="Jump to reviewed question"
            >
              {matching.length > 20 && (
                <button
                  type="button"
                  disabled={pageStart === 0}
                  onClick={() => setReviewIndex(Math.max(0, pageStart - 20))}
                  aria-label="Previous group of questions"
                >
                  ‹
                </button>
              )}
              {matching.slice(pageStart, pageStart + 20).map(({ entry, number }, offset) => (
                <button
                  type="button"
                  key={entry.itemId}
                  className={entry.gradingStatus}
                  aria-current={pageStart + offset === currentIndex ? 'step' : undefined}
                  aria-label={`Question ${number}, ${statusLabels[entry.gradingStatus] || 'Review'}`}
                  onClick={() => setReviewIndex(pageStart + offset)}
                >
                  {number}
                </button>
              ))}
              {matching.length > 20 && (
                <button
                  type="button"
                  disabled={pageStart + 20 >= matching.length}
                  onClick={() => setReviewIndex(pageStart + 20)}
                  aria-label="Next group of questions"
                >
                  ›
                </button>
              )}
            </div>
            {/* Do not infer or reveal correct answers if the server did not return them. */}
            <article className="perfReview resultStudioQuestion" key={current.entry.itemId}>
              <div className="resultStudioQuestionHead">
                <span className={`perfReviewStatus ${current.entry.gradingStatus}`}>
                  {statusLabels[current.entry.gradingStatus] || 'Review'}
                </span>
                <small>
                  Question {current.number} of {review.length}
                </small>
              </div>
              <h4>{item?.prompt || `Question ${current.number}`}</h4>
              <div className="resultStudioCompare">
                <div className={`resultStudioAnswer ${current.entry.gradingStatus}`}>
                  <small>Your answer</small>
                  <strong>{optionLabel(item, current.entry.submittedAnswer)}</strong>
                </div>
                {current.entry.correctAnswer !== undefined &&
                  current.entry.correctAnswer !== null && (
                    <div className="resultStudioAnswer correct">
                      <small>Correct answer</small>
                      <strong>{optionLabel(item, current.entry.correctAnswer)}</strong>
                    </div>
                  )}
              </div>
              {current.entry.explanation && (
                <div className="perfExplanation resultStudioExplanation">
                  <strong>Explanation</strong>
                  <p>{current.entry.explanation}</p>
                </div>
              )}
            </article>
            <div className="perfReviewPager resultStudioPager">
              <small role="status">
                Answer {currentIndex + 1} of {matching.length} · Question {current.number} of{' '}
                {review.length}
              </small>
              <div className="actions">
                <Button
                  disabled={currentIndex === 0}
                  onClick={() => setReviewIndex(currentIndex - 1)}
                >
                  ← Previous
                </Button>
                <Button
                  secondary={false}
                  disabled={currentIndex >= matching.length - 1}
                  onClick={() => setReviewIndex(currentIndex + 1)}
                >
                  Next →
                </Button>
              </div>
            </div>
          </>
        )}
        {!review.length && <p className="note">No answer review was returned.</p>}
        {review.length > 0 && !matching.length && (
          <p className="note">No answers in this category.</p>
        )}
      </Card>
    </div>
  );
}

// Use the redesigned full history page while preserving the existing compact view.
export function HistoryPanel(props) {
  return props.compact ? <LegacyHistoryPanel {...props} /> : <HistoryStudio {...props} />;
}

// Keep the compact dashboard view; use the new studio only for the full performance page.
export function TopicPanel(props) {
  return props.compact ? <LegacyTopicPanel {...props} /> : <TopicStudio {...props} />;
}
