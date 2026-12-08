'use client';
import React from 'react';
import { Glyph } from './Presentation.js';
import { recentStats, scorePercent, scoreLabel, completionLabel } from '../lib/performance.js';

const PAGE_SIZE = 6;
const percent = (value) => (value === null ? '\u2014' : `${value}%`);
const formatDate = (value, short = false) =>
  Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString(
        undefined,
        short
          ? { month: 'short', day: 'numeric' }
          : { year: 'numeric', month: 'short', day: 'numeric' }
      )
    : 'Date unavailable';
const attemptName = (mode) => (mode === 'mock' ? 'Mock examination' : 'Practice quiz');

// The history API is paginated. Never present a partial history as lifetime statistics.
function HistoryMetric({ icon, label, value, detail }) {
  return (
    <div className="historyStudioMetric">
      <span className="premiumGlyph">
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

// Keep every chart bar on a common 0-100% scale, including zero scores.
function HistoryTrend({ trend }) {
  return (
    <section className="historyStudioSubpanel">
      <h4>
        <Glyph name="chart" /> Recent score trend
      </h4>
      <p className="historyStudioMuted">Last {trend.length} scored attempts, oldest to newest.</p>
      {trend.length ? (
        <div className="historyStudioChart">
          <div className="historyStudioAxis" aria-hidden="true">
            {[100, 75, 50, 25, 0].map((n) => (
              <span key={n}>{n}%</span>
            ))}
          </div>
          <div className="historyStudioPlot" style={{ '--history-columns': trend.length }}>
            {trend.map((r, i) => (
              <div
                key={r.attemptId}
                className="historyStudioBar"
                title={`${formatDate(r.submittedAt)}: ${scoreLabel(r)}`}
              >
                <strong>{scoreLabel(r)}</strong>
                <div className="historyStudioTrack">
                  <i style={{ height: `${scorePercent(r)}%` }} />
                </div>
                <small className="historyStudioBarDate">{formatDate(r.submittedAt, true)}</small>
                <small className="historyStudioBarNumber">#{i + 1}</small>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="historyStudioEmpty">Complete an assessment to see your score trend.</p>
      )}
    </section>
  );
}

// Compare the two most recent scored attempts.
// Summarize valid loaded attempts rather than claiming statistics for unseen history.
function HistorySummary({ stats }) {
  const latest = stats.trend.at(-1);
  const previous = stats.trend.at(-2);

  const difference = latest && previous ? scorePercent(latest) - scorePercent(previous) : null;

  const changeLabel =
    difference === null
      ? 'No previous attempt'
      : difference === 0
        ? 'No change'
        : `${Math.abs(difference)} points ${difference > 0 ? 'higher' : 'lower'}`;

  const changeColor =
    difference > 0 ? 'var(--green)' : difference < 0 ? 'var(--accent)' : 'var(--muted)';

  return (
    <section className="historyStudioSubpanel historyStudioSummary">
      <h4>
        <Glyph name="target" /> Performance summary
      </h4>
      <p className="historyStudioMuted">Your recent performance at a glance.</p>

      <div className="historyStudioSummaryRow">
        <span>Average score</span>
        <strong>{percent(stats.average)}</strong>
      </div>

      <div className="historyStudioAverage" aria-hidden="true">
        <i style={{ width: `${stats.average ?? 0}%` }} />
      </div>

      <div className="historyStudioSummaryRow">
        <span>Previous score</span>
        <strong>{previous ? scoreLabel(previous) : '\u2014'}</strong>
      </div>

      <div className="historyStudioSummaryRow">
        <span>Latest score</span>
        <strong>{latest ? scoreLabel(latest) : '\u2014'}</strong>
      </div>

      <div className="historyStudioSummaryRow">
        <span>Score change</span>
        <strong
          style={{
            color: changeColor,
            whiteSpace: 'normal',
            textAlign: 'right',
          }}
        >
          {difference > 0 ? '\u2197 ' : difference < 0 ? '\u2198 ' : ''}
          {changeLabel}
        </strong>
      </div>
    </section>
  );
}

// Results and history presentation with mode filters, local paging and backend pagination.
export default function HistoryStudio({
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
}) {
  const [page, setPage] = React.useState(0);
  const stats = recentStats(records);
  const ordered = [...records].sort(
    (a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
  );
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const start = current * PAGE_SIZE;
  const visible = ordered.slice(start, start + PAGE_SIZE);
  function changeMode(next) {
    if (next === mode) return;
    setPage(0);
    onMode(next);
  }
  return (
    <div className="historyStudio stack">
      <section className="panel historyStudioOverview">
        <div className="historyStudioHead">
          <span className="premiumGlyph">
            <Glyph name="quiz" size={24} />
          </span>
          <div>
            <h3>Assessment history</h3>
            <p>Review your results for the selected examination.</p>
          </div>
          <button
            type="button"
            className="button secondary historyStudioRefresh"
            disabled={busy}
            onClick={onRefresh}
          >
            {error ? 'Try again' : 'Refresh'}
          </button>
        </div>
        <div className="historyStudioModes" role="group" aria-label="Assessment mode">
          {['practice', 'mock'].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              disabled={busy}
              onClick={() => changeMode(value)}
            >
              {value === 'practice' ? 'Practice' : 'Mock Exams'}
            </button>
          ))}
        </div>
        {error ? (
          <p className="historyStudioEmpty" role="alert">
            {error}
          </p>
        ) : !loaded ? (
          <p className="historyStudioEmpty" role="status">
            {busy ? 'Loading results\u2026' : 'Results have not been loaded.'}
          </p>
        ) : (
          <>
            <div className="historyStudioMetrics">
              <HistoryMetric
                icon="quiz"
                label={cursor ? 'Loaded attempts' : 'Completed attempts'}
                value={stats.count}
                detail={mode === 'mock' ? 'Mock examinations' : 'Practice quizzes'}
              />
              <HistoryMetric
                icon="chart"
                label="Average score"
                value={percent(stats.average)}
                detail="Scored attempts"
              />
              <HistoryMetric
                icon="target"
                label="Best score"
                value={percent(stats.best)}
                detail="Highest percentage"
              />
            </div>
            {cursor && (
              <p className="historyStudioMuted">
                Statistics cover the {records.length} loaded attempts. More results are available
                below.
              </p>
            )}
            <div className="historyStudioAnalytics">
              <HistoryTrend trend={stats.trend} />
              <HistorySummary stats={stats} />
            </div>
          </>
        )}
      </section>
      {loaded && !error && (
        <section className="panel historyStudioList">
          <div className="historyStudioHead">
            <span className="premiumGlyph">
              <Glyph name="layers" size={22} />
            </span>
            <div>
              <h3>Completed assessments</h3>
              <p>Select a result to review your answers.</p>
            </div>
            <small>
              {ordered.length} {cursor ? 'loaded' : 'results'}
            </small>
          </div>
          {visible.length ? (
            <>
              <div className="historyStudioTable">
                <div className="historyStudioTableHead" aria-hidden="true">
                  <span>Assessment</span>
                  <span>Date</span>
                  <span>Status</span>
                  <span>Score</span>
                  <span>Marks</span>
                  <span>Review</span>
                </div>
                {visible.map((r) => (
                  <button
                    className="historyStudioRow"
                    type="button"
                    key={r.attemptId}
                    disabled={busy}
                    onClick={() => onOpen(r.attemptId)}
                    aria-label={`View review: ${attemptName(r.mode)}, ${formatDate(r.submittedAt)}, ${scoreLabel(r)}`}
                  >
                    <span className="historyStudioRowName">
                      <span className="premiumGlyph">
                        <Glyph name="quiz" size={18} />
                      </span>
                      <b>{attemptName(r.mode)}</b>
                    </span>
                    <span className="historyStudioRowDate">{formatDate(r.submittedAt)}</span>
                    <span
                      className={
                        'historyStudioStatus ' +
                        (r.completionReason === 'user_submit' ? 'submitted' : '')
                      }
                    >
                      {completionLabel(r.completionReason)}
                    </span>
                    <strong className="historyStudioRowScore">{scoreLabel(r)}</strong>
                    <span className="historyStudioRowMarks">
                      {r.earnedMarks}/{r.availableMarks}
                    </span>
                    <span className="historyStudioReviewLink">
                      View review <Glyph name="arrow" size={16} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="historyStudioPagination">
                <small>
                  Showing {start + 1}
                  {'\u2013'}
                  {start + visible.length} of {ordered.length}
                  {cursor ? ' loaded' : ''}
                </small>
                <div className="historyStudioPageButtons">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || current === 0}
                    onClick={() => setPage(current - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busy || current >= pageCount - 1}
                    onClick={() => setPage(current + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="historyStudioEmpty">No completed assessments in this mode yet.</p>
          )}
          {cursor && (
            <button
              type="button"
              className="button secondary historyStudioMore"
              disabled={busy}
              onClick={onMore}
            >
              Load more results
            </button>
          )}
        </section>
      )}
    </div>
  );
}
